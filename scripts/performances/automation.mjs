import { createHash, randomUUID } from 'node:crypto';
import accounts from '../../data/performances/accounts.json' with { type: 'json' };
import eventAliases from '../../data/performances/event-aliases.json' with { type: 'json' };
import { createDatabase } from '../../server/db.mjs';
import { loadPerformanceCatalog } from '../../server/catalog.mjs';
import { automationAdmin } from './database.mjs';
import { parseEvents } from './discover.mjs';
import { prepareInbox, applyInbox } from './inbox.mjs';
import { draftPayload } from './import.mjs';
import { attendanceWarnings, enrichEventParticipation } from './event-participation.mjs';
import { createFxTwitter } from './fxtwitter.mjs';
import { eventKind } from './events/kind.mjs';
import { isNeverLive } from './events/kinds.mjs';
import { refreshGroupEvents } from './events/refresh.mjs';
import { NOT_A_LIVE, dropSetlistJobs } from './events/store.mjs';
import {
  AUTO_PUBLISHED_NOTE,
  OTHER_POST_DIFFERS,
  autoPublishBlockers,
  isAutoPublished,
  sameSetlist
} from './auto-publish.mjs';
import {
  automaticDraftCandidate,
  automaticEventDraft,
  IMAGE_ATTACHED,
  LISTED,
  matchDoubts,
  matchDraftEvent,
  movedDraft,
  nextSetlistCheck,
  parseAutomaticSetlist,
  QUEUED_NOTE,
  retryAfterMiss,
  uuid,
  verifiedPost
} from './automation-core.mjs';

const DISMISSED = 'dismissed';
const actor =
  'https://www.eventernote.com/actors/%E3%83%94%E3%83%A5%E3%82%A2%E3%83%AA%E3%83%BC%E3%83%A2%E3%83%B3%E3%82%B9%E3%82%BF%E3%83%BC/27945/events?actor_id=27945&limit=20&page=';
/** Tells a draft that a run saved itself from one that somebody edited since. */
const revisionName = ({ revisionId, revisionNumber }) => `${revisionId}:${revisionNumber}`;
const hash = (s) => createHash('sha256').update(s).digest('hex');

async function request(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'PuremonPerformanceArchive/1.0' },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Public source returned HTTP ${response.status}`);
  return response.text();
}

export async function runAutomaticUpdate({
  now = new Date(),
  dryRun = false,
  eventIds = [],
  force = false,
  autoPublish = process.env.PERFORMANCE_AUTO_PUBLISH === 'true',
  onPublish = () => {},
  onEvents = () => {},
  database = createDatabase()
} = {}) {
  if (
    !Array.isArray(eventIds) ||
    eventIds.length > 10 ||
    eventIds.some((id) => typeof id !== 'string' || !/^\d+$/.test(id))
  )
    throw new Error('Event IDs must be an array of at most ten numeric strings');
  if (dryRun) {
    const catalog = await loadPerformanceCatalog(database);
    const drafts = await database.select(
      'performance_revisions',
      ['performance_id', 'event_snapshot'],
      'status',
      ['draft']
    );
    const events = [];
    const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    for (let page = 1; page <= 3; page++) {
      const html = await request(`${actor}${page}`);
      if (!html.includes('gb_event_list') || !html.includes('ピュアリーモンスターのイベント'))
        throw new Error('Eventernote listing source validation failed');
      const found = parseEvents(html, page);
      events.push(...found);
      if (
        !found.length ||
        found.some((event) => event.date < today) ||
        !html.includes(`page=${page + 1}`)
      )
        break;
      if (page === 3)
        throw new Error('Discovery page cap reached before current events; review coverage');
    }
    const cutoff = new Date(now.getTime() + 9 * 3600000 - 7 * 86400000).toISOString().slice(0, 10);
    return {
      status: 'dry_run',
      dryRun: true,
      databaseWrites: 0,
      providerRequests: 0,
      discovered: events.length,
      queue: events
        .filter((event) => event.date >= cutoff)
        .map((event) => ({
          externalEventId: event.id,
          title: event.title,
          date: event.date,
          action: catalog.events.some((item) => item.eventernoteUrl === event.detailUrl)
            ? 'published'
            : drafts.some((item) => item.event_snapshot.eventernoteUrl === event.detailUrl)
              ? 'draft_exists'
              : eventAliases.aliases.some(
                    (alias) => alias.reviewed && alias.externalEventId === event.id
                  )
                ? 'reviewed_alias'
                : /中止|キャンセル|延期/.test(event.title)
                  ? 'cancelled'
                  : !event.venue
                    ? 'requires_review'
                    : 'create_unpublished_draft'
        }))
    };
  }
  const owner = randomUUID();
  const acquired = await database.rpc('performance_automation_acquire_tick_lock', {
    p_owner: owner,
    p_lease_seconds: 900
  });
  if (!acquired) return { status: 'already_running' };
  let run;
  try {
    [run] = (
      await database.query(
        'insert into public.performance_automation_runs default values returning id'
      )
    ).rows;
  } catch (error) {
    await database.rpc('performance_automation_release_tick_lock', { p_owner: owner });
    throw error;
  }
  const result = {
    discovered: 0,
    queued: [],
    drafted: [],
    published: [],
    confirmed: [],
    reviewNeeded: [],
    retryScheduled: [],
    providerRequests: 0,
    dryRun
  };
  let admin;
  let adminCatalog;
  const getAdmin = async () => {
    if (!admin) {
      admin = await automationAdmin(database);
      adminCatalog = await admin.rpc('get_performance_admin_catalog');
    }
    return admin;
  };
  const state = async (name) =>
    (await database.select('performance_automation_state', ['value'], 'key', [name]))[0]?.value;
  const saveState = (name, value) =>
    database.insert(
      'performance_automation_state',
      [{ key: name, value, updated_at: new Date().toISOString() }],
      { conflict: ['key'] }
    );
  const saveJob = (id, values) =>
    database.update('performance_automation_jobs', { external_event_id: id }, values);
  const fx = createFxTwitter();
  const memberTimelines = async (since) => {
    const tweets = [];
    const failures = [];
    const active = accounts.accounts.filter((a) => a.enabled !== false && a.userId);
    for (const account of active) {
      result.providerRequests++;
      try {
        const timeline = await fx.timeline(account.userId, since * 1000);
        tweets.push(...timeline.tweets);
        if (!timeline.complete)
          failures.push(
            `FxTwitter timeline for @${account.handle} did not reach ${new Date(since * 1000).toISOString()}`
          );
      } catch (error) {
        failures.push(`@${account.handle}: ${error.message}`);
      }
    }
    if (failures.length === active.length) throw new Error(failures.join('; '));
    return { tweets, failures };
  };
  try {
    const catalog = await loadPerformanceCatalog(database);
    const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    const discovered = [];
    const eventErrors = [];
    const lastDiscovery = await state('discovery');
    if (lastDiscovery?.date !== today || lastDiscovery.eventErrors || dryRun || force) {
      for (let page = 1; page <= 3; page++) {
        const html = await request(`${actor}${page}`);
        if (!html.includes('gb_event_list') || !html.includes('ピュアリーモンスターのイベント'))
          throw new Error('Eventernote listing source validation failed');
        const events = parseEvents(html, page);
        discovered.push(...events);
        if (
          !events.length ||
          events.some((e) => e.date < today) ||
          !html.includes(`page=${page + 1}`)
        )
          break;
        if (page === 3)
          throw new Error('Discovery page cap reached before current events; review coverage');
      }
      let groupEvents = new Map();
      try {
        const { byEventernoteId, errors, ...changes } = await refreshGroupEvents({
          database,
          discovered,
          catalog,
          read: request,
          now
        });
        groupEvents = byEventernoteId;
        eventErrors.push(...errors);
        result.events = changes;
        if (changes.added || changes.changed || changes.removed) onEvents();
      } catch (error) {
        eventErrors.push(`Events: ${error.message}`);
      }
      for (const event of discovered) {
        const cutoff = new Date(now.getTime() + 9 * 3600000 - 7 * 86400000)
          .toISOString()
          .slice(0, 10);
        if (event.date < cutoff) continue;
        const alias = eventAliases.aliases.find(
          (a) => a.reviewed && a.externalEventId === event.id
        );
        const existing = catalog.events.find(
          (e) =>
            e.eventernoteUrl ===
            (alias
              ? `https://www.eventernote.com/events/${alias.canonicalEventId}`
              : event.detailUrl)
        );
        const kind = groupEvents.get(event.id)?.kind ?? eventKind({ title: event.title }).kind;
        if (!existing && isNeverLive(kind)) {
          await dropSetlistJobs(database, [event.id]);
          continue;
        }
        const job = await database.first(
          'select * from public.performance_automation_jobs where external_event_id = $1',
          [event.id]
        );
        const prior = job?.last_error === NOT_A_LIVE ? null : job;
        const due = nextSetlistCheck(event);
        const status = /中止|キャンセル|延期/.test(event.title)
          ? 'cancelled'
          : existing
            ? 'completed'
            : due
              ? 'pending'
              : 'review_needed';
        const changes = prior ? LISTED.filter((k) => prior.event_snapshot[k] !== event[k]) : [];
        const changed = changes.length > 0;
        // Kept until the waiting draft has followed.
        const moved = [...new Set([...(prior?.event_snapshot.moved ?? []), ...changes])];
        if (prior?.status === 'cancelled' && prior.last_error === DISMISSED) continue;
        if (
          prior?.last_error?.startsWith(OTHER_POST_DIFFERS) &&
          catalog.performances.some(
            (item) => item.eventId === existing?.id && isAutoPublished(item)
          )
        )
          continue;
        const rescheduled =
          prior?.status === 'pending' &&
          prior.attempts === 0 &&
          due &&
          Date.parse(prior.due_at) > now.getTime() &&
          Date.parse(prior.due_at) !== Date.parse(due);
        if (!prior || changed || rescheduled || existing || status === 'cancelled') {
          if (!dryRun)
            await database.insert(
              'performance_automation_jobs',
              [
                {
                  external_event_id: event.id,
                  event_snapshot: moved.length ? { ...event, moved } : event,
                  due_at: due ?? `${event.date}T22:00:00Z`,
                  status,
                  attempts: changed ? 0 : (prior?.attempts ?? 0),
                  retry_at: changed ? null : (prior?.retry_at ?? null),
                  last_error: due ? '' : 'Overnight timing requires review',
                  performance_id: existing
                    ? (catalog.performances.find((p) => p.eventId === existing.id)?.id ?? null)
                    : null,
                  updated_at: now.toISOString()
                }
              ],
              {
                conflict: ['external_event_id']
              }
            );
        }
      }
      result.discovered = discovered.length;
      if (!dryRun)
        await saveState('discovery', {
          date: today,
          events: discovered.length,
          ...(eventErrors.length ? { eventErrors: eventErrors.length } : {})
        });
    }
    const queueJobs = await database.json(
      `select * from public.performance_automation_jobs where status <> 'cancelled'`
    );
    const queueCutoff = new Date(now.getTime() + 9 * 3600000 - 7 * 86400000)
      .toISOString()
      .slice(0, 10);
    const evidenceBlocked = new Set();
    const unreadPages = new Set();
    const blockedErrors = [];
    for (const job of queueJobs) {
      if (
        job.event_snapshot.date < queueCutoff ||
        eventAliases.aliases.some(
          (alias) => alias.reviewed && alias.externalEventId === job.external_event_id
        ) ||
        catalog.events.some((event) => event.eventernoteUrl === job.event_snapshot.detailUrl)
      )
        continue;
      if (!job.event_snapshot.title || !job.event_snapshot.venue) {
        result.reviewNeeded.push(job.external_event_id);
        await saveJob(job.external_event_id, {
          status: 'review_needed',
          last_error: 'Event title or venue missing; draft creation withheld'
        });
        continue;
      }
      await getAdmin();
      const existingEvent = adminCatalog.events.find(
        (event) => event.eventernoteUrl === job.event_snapshot.detailUrl
      );
      let performance = adminCatalog.performances.find(
        (performance) => performance.eventId === existingEvent?.id
      );
      const untouched =
        !performance ||
        (performance.status === 'draft' &&
          !performance.entries.length &&
          performance.notes === QUEUED_NOTE);
      if (untouched) {
        const waiting = performance
          ? draftPayload(adminCatalog, performance, existingEvent.version, {
              currentRevisionId: null,
              latestDraftId: performance.revisionId,
              revisionNumber: performance.revisionNumber
            })
          : automaticEventDraft(
              job.event_snapshot,
              now,
              (
                await database.select('group_events', ['id'], 'eventernote_id', [
                  job.external_event_id
                ])
              )[0]?.id
            );
        const moved = performance ? movedDraft(waiting, job.event_snapshot, now) : null;
        const base = moved ?? waiting;
        let enriched;
        try {
          enriched = await enrichEventParticipation(
            job.event_snapshot,
            base,
            adminCatalog,
            request,
            now
          );
          job.event_snapshot = { ...job.event_snapshot, participationDetail: enriched.detail };
          await saveJob(job.external_event_id, {
            event_snapshot: job.event_snapshot
          });
          const warnings = attendanceWarnings(enriched.detail);
          if (warnings.length) {
            result.reviewNeeded.push(job.external_event_id);
            await saveJob(job.external_event_id, {
              last_error: `Event participation evidence: ${warnings.join('; ')}`
            });
          }
        } catch (error) {
          unreadPages.add(job.external_event_id);
          result.reviewNeeded.push(job.external_event_id);
          await saveJob(job.external_event_id, {
            last_error: `Event participation evidence: ${error.message}`
          });
          if (!performance) {
            evidenceBlocked.add(job.external_event_id);
            blockedErrors.push(`${job.external_event_id}: ${error.message}`);
            continue;
          }
        }
        const payload = enriched?.payload ?? base;
        if (
          !performance ||
          moved ||
          JSON.stringify(payload.performance.participation) !==
            JSON.stringify(performance.participation)
        ) {
          const created = !performance;
          performance = await admin.rpc('save_performance_draft', {
            p_payload: payload,
            p_expected_revision: null
          });
          if (created) {
            adminCatalog.events.push(payload.event);
            adminCatalog.performances.push(performance);
            result.queued.push(performance.id);
          } else {
            adminCatalog.performances = adminCatalog.performances.map((item) =>
              item.id === performance.id ? performance : item
            );
            adminCatalog.events = adminCatalog.events.map((item) =>
              item.id === payload.event.id ? { ...payload.event, version: item.version } : item
            );
          }
          for (const source of payload.sources)
            if (!adminCatalog.sources.some((item) => item.id === source.id))
              adminCatalog.sources.push(source);
        }
        if (job.event_snapshot.moved) {
          const { moved: _followed, ...event_snapshot } = job.event_snapshot;
          job.event_snapshot = event_snapshot;
          await saveJob(job.external_event_id, { event_snapshot });
        }
      }
      if (job.performance_id !== performance.id)
        await saveJob(job.external_event_id, { performance_id: performance.id });
    }
    const jobs = await database.json(
      `select * from public.performance_automation_jobs where status = 'pending' and ${
        eventIds.length ? 'external_event_id = any($1::text[])' : 'due_at <= $1::timestamptz'
      }`,
      [eventIds.length ? eventIds : now.toISOString()]
    );
    const dueJobs = jobs.filter(
      (job) =>
        !evidenceBlocked.has(job.external_event_id) &&
        (eventIds.length || force || !job.retry_at || Date.parse(job.retry_at) <= now.getTime())
    );
    if (!dueJobs.length) {
      if (evidenceBlocked.size || eventErrors.length) {
        result.error = [...eventErrors, ...blockedErrors].join('; ');
        result.status = 'partial';
        return result;
      }
      result.status = 'no_due_events';
      return result;
    }
    const since = Math.floor(
      Date.parse(`${dueJobs.map((j) => j.event_snapshot.date).sort()[0]}T00:00:00+09:00`) / 1000
    );
    const cached = await database.json(
      `select raw_payload from public.performance_source_posts
       where posted_at >= $1::timestamptz order by posted_at desc limit 100`,
      [`${dueJobs.map((job) => job.event_snapshot.date).sort()[0]}T00:00:00+09:00`]
    );
    const cachedPosts = cached
      .map((item) => item.raw_payload)
      .filter(
        (post) =>
          post?.text?.includes('#ピュアモンセトリ') &&
          accounts.accounts.some(
            (account) => account.enabled !== false && String(account.userId) === post.authorId
          ) &&
          !catalog.sources.some((source) => source.kind === 'tweet' && source.url === post.url)
      );
    const allEvents = queueJobs
      .map((job) => job.event_snapshot)
      .filter(
        (event) =>
          !eventAliases.aliases.some(
            (alias) => alias.reviewed && alias.externalEventId === event.id
          )
      );
    const parents = {};
    let parentRequestUsed = false;
    const loadParents = async (posts) => {
      for (const post of posts) {
        if (!post.inReplyToId || parents[post.inReplyToId]) continue;
        const [cached] = await database.select(
          'performance_source_posts',
          ['raw_payload'],
          'post_id',
          [post.inReplyToId]
        );
        if (cached?.raw_payload) parents[post.inReplyToId] = cached.raw_payload;
      }
      let missing = [
        ...new Set(posts.map((post) => post.inReplyToId).filter((id) => id && !parents[id]))
      ];
      if (!missing.length) return;
      const responses = await database.json(
        `select response from public.performance_automation_budget_ledger
         where provider = 'twitterapi' and endpoint = '/twitter/tweets' and status = 'succeeded'
         order by created_at desc limit 100`
      );
      for (const cached of responses) {
        for (const tweet of cached.response?.tweets ?? []) {
          const parent = verifiedPost(tweet, accounts);
          if (parent && missing.includes(parent.id)) parents[parent.id] = parent;
        }
      }
      missing = missing.filter((id) => !parents[id]);
      if (!missing.length || parentRequestUsed) return;
      missing = missing.slice(0, 20);
      parentRequestUsed = true;
      result.providerRequests++;
      for (const tweet of await fx.statuses(missing)) {
        const parent = verifiedPost(tweet, accounts);
        if (parent && missing.includes(parent.id)) parents[parent.id] = parent;
      }
    };
    await loadParents(cachedPosts);
    const eventOf = (post) => {
      const entries = parseAutomaticSetlist(post, catalog).slots.flatMap((slot) => slot.entries);
      return matchDraftEvent(post, parents[post.inReplyToId], allEvents, (live) => {
        const known = catalog.events.find((item) => item.eventernoteUrl === live.detailUrl);
        const online = catalog.performances.find(
          (item) => item.eventId === known?.id && item.status === 'published'
        );
        return Boolean(online) && !sameSetlist(online.entries, entries);
      });
    };
    const covered = new Set(cachedPosts.map((post) => eventOf(post)?.id));
    const response = dueJobs.every((job) => covered.has(job.external_event_id))
      ? null
      : await memberTimelines(since);
    const posts = [
      ...new Map(
        [
          ...cachedPosts,
          ...(response?.tweets ?? [])
            .map((tweet) => verifiedPost(tweet, accounts))
            .filter((post) => post?.text.includes('#ピュアモンセトリ'))
        ].map((post) => [post.id, post])
      ).values()
    ];
    for (const tweet of response?.tweets ?? []) {
      const parent = verifiedPost(tweet, accounts);
      if (parent) parents[parent.id] ??= parent;
    }
    await loadParents(posts);
    const publishRevision = async (revisionId) => {
      await admin.rpc('publish_performance_revision', { p_revision_id: revisionId });
      onPublish();
    };
    const retriedEvents = new Set();
    const postErrors = [];
    for (const post of posts) {
      const already = catalog.sources.some((s) => s.kind === 'tweet' && s.url === post.url);
      if (already) continue;
      const extraction = parseAutomaticSetlist(post, catalog);
      const parent = parents[post.inReplyToId];
      const event = eventOf(post);
      if (event && evidenceBlocked.has(event.id)) {
        result.reviewNeeded.push(post.id);
        continue;
      }
      try {
        if (extraction.slots.length)
          await database.transaction((db) =>
            applyInbox(
              prepareInbox(accounts, { [post.id]: post }, [extraction]),
              db,
              accounts.verifiedAt
            )
          );
        else await archiveImagePost(database, post, extraction);
        if (!event) {
          result.reviewNeeded.push(post.id);
          continue;
        }
        await getAdmin();
        const draftEvent = adminCatalog.events.find(
          (item) => item.eventernoteUrl === event.detailUrl
        );
        const queued = adminCatalog.performances.find((item) => item.eventId === draftEvent?.id);
        const sourceId = uuid(`tweet-${post.id}`);
        const postSource = { ...extraction.source, id: sourceId };
        if (autoPublish && isAutoPublished(queued)) {
          const entries = extraction.slots.flatMap((slot) => slot.entries);
          retriedEvents.add(event.id);
          if (
            extraction.unresolved.some((item) => item !== IMAGE_ATTACHED) ||
            !sameSetlist(queued.entries, entries)
          ) {
            await saveJob(event.id, {
              status: 'review_needed',
              last_error: `${OTHER_POST_DIFFERS}: ${post.url}`
            });
            result.reviewNeeded.push(post.id);
            continue;
          }
          const confirmed = await admin.rpc('save_performance_draft', {
            p_payload: draftPayload(
              { ...adminCatalog, sources: [...adminCatalog.sources, postSource] },
              {
                ...queued,
                notes: '',
                sourceIds: [...queued.sourceIds, sourceId],
                sourceSlots: [...(queued.sourceSlots ?? []), { sourceId, slotIndex: 0 }]
              },
              draftEvent.version,
              {
                currentRevisionId: queued.revisionId,
                revisionNumber: queued.revisionNumber
              }
            ),
            p_expected_revision: queued.revisionId
          });
          await publishRevision(confirmed.revisionId);
          await saveJob(event.id, { status: 'completed', last_error: '' });
          result.confirmed.push(queued.id);
          continue;
        }
        const interrupted = queued?.status === 'draft' && event.publishing === revisionName(queued);
        if (
          !queued ||
          queued.status !== 'draft' ||
          (!interrupted && (queued.entries.length || queued.notes !== QUEUED_NOTE))
        ) {
          retriedEvents.add(event.id);
          await saveJob(event.id, {
            status: 'review_needed',
            last_error: 'Existing draft requires owner review; automatic changes withheld'
          });
          result.reviewNeeded.push(post.id);
          continue;
        }
        await archiveImagePost(database, parent, null);
        const parentId = uuid(`tweet-${parent.id}`);
        const candidate = automaticDraftCandidate(queued, post, parent, extraction, adminCatalog);
        const publishNow =
          autoPublish &&
          !autoPublishBlockers({
            post,
            extraction,
            candidate,
            warnings: [
              ...matchDoubts(event, draftEvent),
              ...(event.participationDetail?.checkedOn === today && !unreadPages.has(event.id)
                ? attendanceWarnings(event.participationDetail)
                : ['Event page was not read'])
            ],
            posts: posts.filter((other) => eventOf(other)?.id === event.id).length
          }).length;
        if (interrupted) {
          // An earlier run saved this draft and broke off before it could publish it.
          if (publishNow && sameSetlist(candidate.entries, queued.entries)) {
            await publishRevision(queued.revisionId);
            await saveJob(event.id, { status: 'completed', last_error: '' });
            result.published.push(queued.id);
          } else {
            await saveJob(event.id, {
              status: 'review_needed',
              last_error: 'Existing draft requires owner review; automatic changes withheld'
            });
            result.reviewNeeded.push(post.id);
          }
          retriedEvents.add(event.id);
          continue;
        }
        if (publishNow) candidate.notes = AUTO_PUBLISHED_NOTE;
        const sources = [
          ...new Map(
            [
              ...adminCatalog.sources,
              postSource,
              {
                id: parentId,
                kind: 'tweet',
                url: parent.url,
                title: `@${parent.handle}`,
                authorMemberId: parent.memberId,
                postedAt: parent.postedAt,
                excerpt: parent.text,
                mediaUrls: parent.mediaUrls
              }
            ].map((source) => [source.id, source])
          ).values()
        ];
        const payload = draftPayload({ ...adminCatalog, sources }, candidate, draftEvent.version, {
          currentRevisionId: null,
          latestDraftId: queued.revisionId,
          revisionNumber: queued.revisionNumber
        });
        if (payload.event.status === 'scheduled') payload.event.status = 'completed';
        const saved = await admin.rpc('save_performance_draft', {
          p_payload: payload,
          p_expected_revision: null
        });
        if (publishNow) event.publishing = revisionName(saved);
        await saveJob(event.id, {
          event_snapshot: event,
          status: 'review_needed',
          performance_id: saved.id,
          last_error: extraction.unresolved.join('; ') || 'Unpublished draft ready for review',
          updated_at: now.toISOString()
        });
        result.drafted.push(saved.id);
        retriedEvents.add(event.id);
        adminCatalog.performances = adminCatalog.performances.map((item) =>
          item.id === saved.id ? saved : item
        );
        if (publishNow) {
          await publishRevision(saved.revisionId);
          await saveJob(event.id, { status: 'completed', last_error: '' });
          result.published.push(saved.id);
        } else result.reviewNeeded.push(post.id);
      } catch (error) {
        postErrors.push(`${post.url}: ${error.message}`);
        if (!event) continue;
        const needsReview = /requires manual review|identity changed|Existing event/.test(
          error.message
        );
        const job = queueJobs.find((j) => j.external_event_id === event.id);
        const attempts = (job?.attempts ?? 0) + 1;
        const retryAt = needsReview || !job ? null : retryAfterMiss(job.due_at, now);
        if (!retryAt) result.reviewNeeded.push(post.id);
        else result.retryScheduled.push(event.id);
        retriedEvents.add(event.id);
        await saveJob(event.id, {
          status: retryAt ? 'pending' : 'review_needed',
          attempts,
          retry_at: retryAt,
          last_error: error.message
        });
      }
    }
    await saveState('tweet_page', {});
    for (const job of dueJobs) {
      if (retriedEvents.has(job.external_event_id)) continue;
      const [current] = await database.select(
        'performance_automation_jobs',
        ['status'],
        'external_event_id',
        [job.external_event_id]
      );
      if (current.status !== 'pending') continue;
      const attempts = job.attempts + (response?.failures.length ? 0 : 1);
      const retryAt = retryAfterMiss(job.due_at, now);
      if (!retryAt) result.reviewNeeded.push(job.external_event_id);
      else result.retryScheduled.push(job.external_event_id);
      await saveJob(job.external_event_id, {
        attempts,
        status: retryAt ? 'pending' : 'review_needed',
        retry_at: retryAt,
        last_error: response?.failures.join('; ') || 'No unambiguous member setlist found'
      });
    }
    result.error = [
      ...eventErrors,
      ...blockedErrors,
      ...(response?.failures ?? []),
      ...postErrors
    ].join('; ');
    result.status =
      result.error || result.reviewNeeded.length || result.retryScheduled.length
        ? 'partial'
        : 'completed';
    return result;
  } catch (error) {
    result.status = 'failed';
    result.error = error.message;
    throw error;
  } finally {
    await database
      .update(
        'performance_automation_runs',
        { id: run.id },
        {
          finished_at: new Date().toISOString(),
          status:
            result.status === 'failed'
              ? 'failed'
              : result.status === 'partial'
                ? 'partial'
                : 'completed',
          result,
          last_error: result.error ?? ''
        }
      )
      .catch((error) => console.error('Automation run log failed', error));
    await database.rpc('performance_automation_release_tick_lock', { p_owner: owner });
  }
}

export async function archiveImagePost(database, post, extraction) {
  const [account] = await database.select(
    'performance_member_accounts',
    ['id'],
    'platform_user_id',
    [post.authorId]
  );
  if (!account) throw new Error(`No verified account for ${post.url}`);
  const sourceId = uuid(`tweet-${post.id}`);
  await database.insert(
    'performance_sources',
    [
      {
        id: sourceId,
        kind: 'tweet',
        url: post.url,
        title: extraction ? `Setlist by @${post.handle}` : `@${post.handle}`,
        author_member_id: post.memberId,
        posted_at: post.postedAt,
        excerpt: post.text,
        media_urls: post.mediaUrls
      }
    ],
    {
      conflict: ['id'],
      ignore: true
    }
  );
  const canonical = {
    id: post.id,
    authorId: post.authorId,
    text: post.text,
    postedAt: post.postedAt,
    url: post.url,
    mediaUrls: post.mediaUrls,
    quotedPostId: post.quotedPostId,
    inReplyToId: post.inReplyToId
  };
  const stable = (value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, stable(value[k])])
        )
      : Array.isArray(value)
        ? value.map(stable)
        : value;
  await database.insert(
    'performance_source_posts',
    [
      {
        post_id: post.id,
        source_id: sourceId,
        member_account_id: account.id,
        author_user_id: post.authorId,
        raw_text: post.text,
        raw_payload: post,
        author_handle: post.handle,
        reply_to_post_id: post.inReplyToId,
        quote_post_id: post.quotedPostId,
        posted_at: post.postedAt,
        fetched_at: post.fetchedAt,
        content_hash: hash(JSON.stringify(stable(canonical)))
      }
    ],
    {
      conflict: ['post_id'],
      ignore: true
    }
  );
  if (extraction)
    await database.insert(
      'performance_extractions',
      [
        {
          id: uuid(`performance-inbox-extraction:${post.id}`),
          source_post_id: post.id,
          input_hash: hash(post.text),
          extractor_version: 'performance-inbox-v1',
          transcription: '',
          candidates: { ...extraction, source: { ...extraction.source, id: sourceId } },
          unresolved_fields: extraction.unresolved
        }
      ],
      { conflict: ['id'] }
    );
}
