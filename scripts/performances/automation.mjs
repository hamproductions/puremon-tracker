import { createClient } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import accounts from '../../data/performances/accounts.json' with { type: 'json' };
import eventAliases from '../../data/performances/event-aliases.json' with { type: 'json' };
import { parseEvents } from './discover.mjs';
import { prepareInbox, applyInbox } from './inbox.mjs';
import { draftPayload } from './import.mjs';
import { enrichEventParticipation } from './event-participation.mjs';
import { createFxTwitter } from './fxtwitter.mjs';
import {
  automaticDraftCandidate,
  automaticEventDraft,
  matchDraftEvent,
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
const hash = (s) => createHash('sha256').update(s).digest('hex');
const check = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};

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
  force = false
} = {}) {
  if (
    !Array.isArray(eventIds) ||
    eventIds.length > 10 ||
    eventIds.some((id) => typeof id !== 'string' || !/^\d+$/.test(id))
  )
    throw new Error('Event IDs must be an array of at most ten numeric strings');
  const url = process.env.PUBLIC_ENV__SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Automation Supabase configuration is missing');
  const service = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  if (dryRun) {
    const catalog = check(await service.rpc('get_performance_catalog'));
    const drafts = check(
      await service
        .from('performance_revisions')
        .select('performance_id,event_snapshot')
        .eq('status', 'draft')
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
  const acquired = check(
    await service.rpc('performance_automation_acquire_tick_lock', {
      p_owner: owner,
      p_lease_seconds: 900
    })
  );
  if (!acquired) return { status: 'already_running' };
  let run;
  try {
    run = check(await service.from('performance_automation_runs').insert({}).select('id').single());
  } catch (error) {
    await service.rpc('performance_automation_release_tick_lock', { p_owner: owner });
    throw error;
  }
  const result = {
    discovered: 0,
    queued: [],
    drafted: [],
    published: [],
    reviewNeeded: [],
    retryScheduled: [],
    providerRequests: 0,
    dryRun
  };
  let admin;
  let adminCatalog;
  const getAdmin = async () => {
    if (!admin) {
      const auth = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const login = check(
        await auth.auth.signInWithPassword({
          email: process.env.PERFORMANCE_AUTOMATION_EMAIL,
          password: process.env.PERFORMANCE_AUTOMATION_PASSWORD
        })
      );
      admin = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${login.session.access_token}` } }
      });
      adminCatalog = check(await admin.rpc('get_performance_admin_catalog'));
    }
    return admin;
  };
  const state = async (name) =>
    check(
      await service
        .from('performance_automation_state')
        .select('value')
        .eq('key', name)
        .maybeSingle()
    )?.value;
  const saveState = async (name, value) =>
    check(
      await service
        .from('performance_automation_state')
        .upsert({ key: name, value, updated_at: new Date().toISOString() })
    );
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
    const catalog = check(await service.rpc('get_performance_catalog'));
    const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    const discovered = [];
    const lastDiscovery = await state('discovery');
    if (lastDiscovery?.date !== today || dryRun || force) {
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
        const prior = check(
          await service
            .from('performance_automation_jobs')
            .select('*')
            .eq('external_event_id', event.id)
            .maybeSingle()
        );
        const due = nextSetlistCheck(event);
        const status = /中止|キャンセル|延期/.test(event.title)
          ? 'cancelled'
          : existing
            ? 'completed'
            : due
              ? 'pending'
              : 'review_needed';
        const changed =
          prior &&
          ['date', 'venue', 'startTime', 'endTime', 'title'].some(
            (k) => prior.event_snapshot[k] !== event[k]
          );
        if (prior?.status === 'cancelled' && prior.last_error === DISMISSED) continue;
        const rescheduled =
          prior?.status === 'pending' &&
          prior.attempts === 0 &&
          due &&
          Date.parse(prior.due_at) > now.getTime() &&
          Date.parse(prior.due_at) !== Date.parse(due);
        if (!prior || changed || rescheduled || existing || status === 'cancelled') {
          if (!dryRun)
            check(
              await service.from('performance_automation_jobs').upsert({
                external_event_id: event.id,
                event_snapshot: event,
                due_at: due ?? `${event.date}T22:00:00Z`,
                status,
                attempts: changed ? 0 : (prior?.attempts ?? 0),
                retry_at: changed ? null : (prior?.retry_at ?? null),
                last_error: due ? '' : 'Overnight timing requires review',
                performance_id: existing
                  ? catalog.performances.find((p) => p.eventId === existing.id)?.id
                  : null,
                updated_at: now.toISOString()
              })
            );
        }
      }
      result.discovered = discovered.length;
      if (!dryRun) await saveState('discovery', { date: today, events: discovered.length });
    }
    const queueJobs = check(
      await service.from('performance_automation_jobs').select('*').neq('status', 'cancelled')
    );
    const queueCutoff = new Date(now.getTime() + 9 * 3600000 - 7 * 86400000)
      .toISOString()
      .slice(0, 10);
    const evidenceBlocked = new Set();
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
        check(
          await service
            .from('performance_automation_jobs')
            .update({
              status: 'review_needed',
              last_error: 'Event title or venue missing; draft creation withheld'
            })
            .eq('external_event_id', job.external_event_id)
        );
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
        const base = performance
          ? draftPayload(adminCatalog, performance, existingEvent.version, {
              currentRevisionId: null,
              latestDraftId: performance.revisionId,
              revisionNumber: performance.revisionNumber
            })
          : automaticEventDraft(job.event_snapshot, now);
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
          check(
            await service
              .from('performance_automation_jobs')
              .update({
                event_snapshot: job.event_snapshot
              })
              .eq('external_event_id', job.external_event_id)
          );
          if (enriched.detail.warnings.length) {
            result.reviewNeeded.push(job.external_event_id);
            check(
              await service
                .from('performance_automation_jobs')
                .update({
                  last_error: `Event participation evidence: ${enriched.detail.warnings.join('; ')}`
                })
                .eq('external_event_id', job.external_event_id)
            );
          }
        } catch (error) {
          result.reviewNeeded.push(job.external_event_id);
          check(
            await service
              .from('performance_automation_jobs')
              .update({
                last_error: `Event participation evidence: ${error.message}`
              })
              .eq('external_event_id', job.external_event_id)
          );
          if (!performance) {
            evidenceBlocked.add(job.external_event_id);
            blockedErrors.push(`${job.external_event_id}: ${error.message}`);
            continue;
          }
        }
        const payload = enriched?.payload ?? base;
        if (
          !performance ||
          JSON.stringify(payload.performance.participation) !==
            JSON.stringify(performance.participation)
        ) {
          const created = !performance;
          performance = check(
            await admin.rpc('save_performance_draft', {
              p_payload: payload,
              p_expected_revision: null
            })
          );
          if (created) {
            adminCatalog.events.push(payload.event);
            adminCatalog.performances.push(performance);
            result.queued.push(performance.id);
          } else {
            adminCatalog.performances = adminCatalog.performances.map((item) =>
              item.id === performance.id ? performance : item
            );
          }
          for (const source of payload.sources)
            if (!adminCatalog.sources.some((item) => item.id === source.id))
              adminCatalog.sources.push(source);
        }
      }
      if (job.performance_id !== performance.id)
        check(
          await service
            .from('performance_automation_jobs')
            .update({ performance_id: performance.id })
            .eq('external_event_id', job.external_event_id)
        );
    }
    let jobQuery = service
      .from('performance_automation_jobs')
      .select('*')
      .eq('status', 'pending');
    jobQuery = eventIds.length
      ? jobQuery.in('external_event_id', eventIds)
      : jobQuery.lte('due_at', now.toISOString());
    const jobs = check(await jobQuery);
    const dueJobs = jobs.filter(
      (job) =>
        !evidenceBlocked.has(job.external_event_id) &&
        (eventIds.length || force || !job.retry_at || Date.parse(job.retry_at) <= now.getTime())
    );
    if (!dueJobs.length) {
      if (evidenceBlocked.size) {
        result.error = blockedErrors.join('; ');
        result.status = 'partial';
        return result;
      }
      result.status = 'no_due_events';
      return result;
    }
    const since = Math.floor(
      Date.parse(`${dueJobs.map((j) => j.event_snapshot.date).sort()[0]}T00:00:00+09:00`) / 1000
    );
    const cached = check(
      await service
        .from('performance_source_posts')
        .select('raw_payload')
        .gte(
          'posted_at',
          `${dueJobs.map((job) => job.event_snapshot.date).sort()[0]}T00:00:00+09:00`
        )
        .order('posted_at', { ascending: false })
        .limit(100)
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
        const cached = check(
          await service
            .from('performance_source_posts')
            .select('raw_payload')
            .eq('post_id', post.inReplyToId)
            .maybeSingle()
        );
        if (cached?.raw_payload) parents[post.inReplyToId] = cached.raw_payload;
      }
      let missing = [
        ...new Set(posts.map((post) => post.inReplyToId).filter((id) => id && !parents[id]))
      ];
      if (!missing.length) return;
      const responses = check(
        await service
          .from('performance_automation_budget_ledger')
          .select('response')
          .eq('provider', 'twitterapi')
          .eq('endpoint', '/twitter/tweets')
          .eq('status', 'succeeded')
          .order('created_at', { ascending: false })
          .limit(100)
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
    const covered = new Set(
      cachedPosts.map((post) => matchDraftEvent(post, parents[post.inReplyToId], allEvents)?.id)
    );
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
    await loadParents(posts);
    const retriedEvents = new Set();
    const postErrors = [];
    for (const post of posts) {
      const already = catalog.sources.some((s) => s.kind === 'tweet' && s.url === post.url);
      if (already) continue;
      const extraction = parseAutomaticSetlist(post, catalog);
      const parent = parents[post.inReplyToId];
      const event = matchDraftEvent(post, parent, allEvents);
      if (event && evidenceBlocked.has(event.id)) {
        result.reviewNeeded.push(post.id);
        continue;
      }
      try {
        if (extraction.slots.length)
          await applyInbox(
            prepareInbox(accounts, { [post.id]: post }, [extraction]),
            url,
            key,
            accounts.verifiedAt
          );
        else await archiveImagePost(service, post, extraction);
        if (!event) {
          result.reviewNeeded.push(post.id);
          continue;
        }
        await getAdmin();
        const draftEvent = adminCatalog.events.find(
          (item) => item.eventernoteUrl === event.detailUrl
        );
        const queued = adminCatalog.performances.find((item) => item.eventId === draftEvent?.id);
        if (
          !queued ||
          queued.status !== 'draft' ||
          queued.entries.length ||
          queued.notes !== QUEUED_NOTE
        ) {
          retriedEvents.add(event.id);
          check(
            await service
              .from('performance_automation_jobs')
              .update({
                status: 'review_needed',
                last_error: 'Existing draft requires owner review; automatic changes withheld'
              })
              .eq('external_event_id', event.id)
          );
          result.reviewNeeded.push(post.id);
          continue;
        }
        await archiveImagePost(service, parent, null);
        const sourceId = uuid(`tweet-${post.id}`);
        const parentId = uuid(`tweet-${parent.id}`);
        const candidate = automaticDraftCandidate(queued, post, parent, extraction, adminCatalog);
        const sources = [
          ...new Map(
            [
              ...adminCatalog.sources,
              { ...extraction.source, id: sourceId },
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
        const saved = check(
          await admin.rpc('save_performance_draft', {
            p_payload: payload,
            p_expected_revision: null
          })
        );
        check(
          await service
            .from('performance_automation_jobs')
            .update({
              status: 'review_needed',
              performance_id: saved.id,
              last_error: extraction.unresolved.join('; ') || 'Unpublished draft ready for review',
              updated_at: now.toISOString()
            })
            .eq('external_event_id', event.id)
        );
        result.drafted.push(saved.id);
        result.reviewNeeded.push(post.id);
        retriedEvents.add(event.id);
        adminCatalog.performances = adminCatalog.performances.map((item) =>
          item.id === saved.id ? saved : item
        );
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
        check(
          await service
            .from('performance_automation_jobs')
            .update({
              status: retryAt ? 'pending' : 'review_needed',
              attempts,
              retry_at: retryAt,
              last_error: error.message
            })
            .eq('external_event_id', event.id)
        );
      }
    }
    await saveState('tweet_page', {});
    for (const job of dueJobs) {
      if (retriedEvents.has(job.external_event_id)) continue;
      const current = check(
        await service
          .from('performance_automation_jobs')
          .select('status')
          .eq('external_event_id', job.external_event_id)
          .single()
      );
      if (current.status !== 'pending') continue;
      const attempts = job.attempts + (response?.failures.length ? 0 : 1);
      const retryAt = retryAfterMiss(job.due_at, now);
      if (!retryAt) result.reviewNeeded.push(job.external_event_id);
      else result.retryScheduled.push(job.external_event_id);
      check(
        await service
          .from('performance_automation_jobs')
          .update({
            attempts,
            status: retryAt ? 'pending' : 'review_needed',
            retry_at: retryAt,
            last_error: response?.failures.join('; ') || 'No unambiguous member setlist found'
          })
          .eq('external_event_id', job.external_event_id)
      );
    }
    result.error = [...blockedErrors, ...(response?.failures ?? []), ...postErrors].join('; ');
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
    await service
      .from('performance_automation_runs')
      .update({
        finished_at: new Date().toISOString(),
        status:
          result.status === 'failed'
            ? 'failed'
            : result.status === 'partial'
              ? 'partial'
              : 'completed',
        result,
        last_error: result.error ?? ''
      })
      .eq('id', run.id);
    await service.rpc('performance_automation_release_tick_lock', { p_owner: owner });
  }
}

export async function archiveImagePost(service, post, extraction) {
  const account = check(
    await service
      .from('performance_member_accounts')
      .select('id')
      .eq('platform_user_id', post.authorId)
      .single()
  );
  const sourceId = uuid(`tweet-${post.id}`);
  check(
    await service.from('performance_sources').upsert(
      {
        id: sourceId,
        kind: 'tweet',
        url: post.url,
        title: extraction ? `Setlist by @${post.handle}` : `@${post.handle}`,
        author_member_id: post.memberId,
        posted_at: post.postedAt,
        excerpt: post.text,
        media_urls: post.mediaUrls
      },
      { onConflict: 'id', ignoreDuplicates: true }
    )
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
  check(
    await service.from('performance_source_posts').upsert(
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
      },
      { onConflict: 'post_id', ignoreDuplicates: true }
    )
  );
  if (extraction)
    check(
      await service.from('performance_extractions').upsert({
        id: uuid(`performance-inbox-extraction:${post.id}`),
        source_post_id: post.id,
        input_hash: hash(post.text),
        extractor_version: 'performance-inbox-v1',
        transcription: '',
        candidates: { ...extraction, source: { ...extraction.source, id: sourceId } },
        unresolved_fields: extraction.unresolved
      })
    );
}
