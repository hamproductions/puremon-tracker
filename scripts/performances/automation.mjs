import { createClient } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import accounts from '../../data/performances/accounts.json' with { type: 'json' };
import eventAliases from '../../data/performances/event-aliases.json' with { type: 'json' };
import { parseEvents, parseDetail } from './discover.mjs';
import { prepareInbox, applyInbox } from './inbox.mjs';
import { normalizedCatalog, draftPayload } from './import.mjs';
import {
  automaticCatalog,
  matchAutomaticEvent,
  nextSetlistCheck,
  parseAutomaticSetlist,
  uuid,
  verifiedPost
} from './automation-core.mjs';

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

export async function runAutomaticUpdate({ now = new Date(), dryRun = false } = {}) {
  const url = process.env.PUBLIC_ENV__SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Automation Supabase configuration is missing');
  const service = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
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
  const result = { discovered: 0, published: [], reviewNeeded: [], providerRequests: 0, dryRun };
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
  const paid = async (endpoint, params) => {
    const queryHash = hash(JSON.stringify({ endpoint, params }));
    const prior = check(
      await service
        .from('performance_automation_budget_ledger')
        .select('status,response')
        .eq('provider', 'twitterapi')
        .eq('endpoint', endpoint)
        .eq('query_hash', queryHash)
        .maybeSingle()
    );
    if (prior) {
      if (prior.status === 'succeeded' && prior.response) return prior.response;
      throw new Error('Prior provider request is unresolved; no duplicate charge requested');
    }
    if (!process.env.TWITTERAPI_IO_API_KEY) throw new Error('TwitterAPI configuration is missing');
    const reservation = check(
      await service.rpc('performance_automation_reserve_budget', {
        p_provider: 'twitterapi',
        p_endpoint: endpoint,
        p_query_hash: queryHash,
        p_reserved_credits: 300
      })
    );
    try {
      const target = new URL(endpoint, 'https://api.twitterapi.io');
      for (const [k, v] of Object.entries(params)) target.searchParams.set(k, v);
      const response = await fetch(target, {
        headers: { 'X-API-Key': process.env.TWITTERAPI_IO_API_KEY },
        signal: AbortSignal.timeout(25000)
      });
      if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.tweets) || data.tweets.length > 20)
        throw new Error('Provider response exceeds reserved page size');
      check(
        await service.rpc('performance_automation_settle_budget', {
          p_reservation_id: reservation,
          p_actual_credits: Math.max(15, data.tweets.length * 15),
          p_status: 'succeeded',
          p_response: data
        })
      );
      result.providerRequests++;
      return data;
    } catch (error) {
      await service.rpc('performance_automation_settle_budget', {
        p_reservation_id: reservation,
        p_actual_credits: 300,
        p_status: 'unknown',
        p_response: null
      });
      throw error;
    }
  };
  try {
    const catalog = check(await service.rpc('get_performance_catalog'));
    const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    const discovered = [];
    const lastDiscovery = await state('discovery');
    if (lastDiscovery?.date !== today || dryRun) {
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
        if (!prior || changed || existing || status === 'cancelled') {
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
    if (dryRun) {
      result.status = 'dry_run';
      return result;
    }
    const jobs = check(
      await service
        .from('performance_automation_jobs')
        .select('*')
        .eq('status', 'pending')
        .lte('due_at', now.toISOString())
        .lt('attempts', 3)
    );
    const dueJobs = jobs.filter(
      (job) => !job.retry_at || Date.parse(job.retry_at) <= now.getTime()
    );
    let page = await state('tweet_page');
    if (!dueJobs.length) {
      if (page?.cursor) await saveState('tweet_page', {});
      result.status = 'no_due_events';
      return result;
    }
    if (!page?.cursor) {
      const startDate = dueJobs.map((j) => j.event_snapshot.date).sort()[0];
      const authors = accounts.accounts
        .filter((a) => a.enabled !== false && a.userId)
        .map((a) => `from:${a.handle}`)
        .join(' OR ');
      const since = Math.floor(Date.parse(`${startDate}T00:00:00+09:00`) / 1000);
      const until = Math.floor(now.getTime() / 1000);
      page = {
        query: `#ピュアモンセトリ (${authors}) since_time:${since} until_time:${until}`,
        cursor: '',
        pages: 0
      };
    }
    if (page.query.length > 1024) throw new Error('Verified author query exceeds limit');
    const response = await paid('/twitter/tweet/advanced_search', {
      query: page.query,
      queryType: 'Latest',
      cursor: page.cursor
    });
    const posts = response.tweets
      .map((tweet) => verifiedPost(tweet, accounts))
      .filter((p) => p?.text.includes('#ピュアモンセトリ'));
    const parents = {};
    for (const post of posts) {
      if (!post.inReplyToId) continue;
      const cached = check(
        await service
          .from('performance_source_posts')
          .select('raw_payload')
          .eq('post_id', post.inReplyToId)
          .maybeSingle()
      );
      if (cached?.raw_payload) parents[post.inReplyToId] = cached.raw_payload;
    }
    const missing = [
      ...new Set(posts.map((p) => p.inReplyToId).filter((id) => id && !parents[id]))
    ];
    if (missing.length) {
      const parentResponse = await paid('/twitter/tweets', { tweet_ids: missing.join(',') });
      for (const tweet of parentResponse.tweets) {
        const parent = verifiedPost(tweet, accounts);
        if (parent && missing.includes(parent.id)) parents[parent.id] = parent;
      }
    }
    const allEvents = check(
      await service
        .from('performance_automation_jobs')
        .select('event_snapshot')
        .neq('status', 'cancelled')
    )
      .map((j) => j.event_snapshot)
      .filter(
        (event) => !eventAliases.aliases.some((a) => a.reviewed && a.externalEventId === event.id)
      );
    let adminToken;
    const retriedEvents = new Set();
    for (const post of posts) {
      const already = catalog.sources.some((s) => s.kind === 'tweet' && s.url === post.url);
      if (already) continue;
      const extraction = parseAutomaticSetlist(post, catalog);
      const parent = parents[post.inReplyToId];
      const event = matchAutomaticEvent(post, parent, allEvents);
      const extractionWithEntries = extraction.slots.length > 0;
      if (extractionWithEntries)
        await applyInbox(
          prepareInbox(accounts, { [post.id]: post }, [extraction]),
          url,
          key,
          accounts.verifiedAt
        );
      else await archiveImagePost(service, post, extraction);
      if (!event || extraction.unresolved.length) {
        result.reviewNeeded.push(post.id);
        if (event)
          check(
            await service
              .from('performance_automation_jobs')
              .update({
                status: 'review_needed',
                last_error:
                  extraction.unresolved.join('; ') || 'Exact event identity requires review'
              })
              .eq('external_event_id', event.id)
          );
        continue;
      }
      try {
        const detail = parseDetail(await request(event.detailUrl), event);
        if (detail.date !== event.date || detail.title !== event.title)
          throw new Error('Event detail identity changed');
        const candidate = normalizedCatalog(
          automaticCatalog(post, parent, event, detail, extraction, catalog),
          { [post.id]: post, [parent.id]: parent }
        );
        await archiveImagePost(service, parent, null);
        if (!adminToken) {
          const auth = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false }
          });
          const login = check(
            await auth.auth.signInWithPassword({
              email: process.env.PERFORMANCE_AUTOMATION_EMAIL,
              password: process.env.PERFORMANCE_AUTOMATION_PASSWORD
            })
          );
          adminToken = login.session.access_token;
        }
        const admin = createClient(url, key, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${adminToken}` } }
        });
        for (const source of candidate.sources) {
          const exists = check(
            await service.from('performance_sources').select('id').eq('id', source.id).maybeSingle()
          );
          if (!exists)
            check(
              await service.from('performance_sources').insert({
                id: source.id,
                kind: source.kind,
                url: source.url,
                title: source.title,
                author_member_id: source.authorMemberId ?? null,
                posted_at: source.postedAt ?? null,
                excerpt: source.excerpt ?? null,
                media_urls: source.mediaUrls
              })
            );
        }
        const payload = draftPayload(candidate, candidate.performances[0], 0, {
          currentRevisionId: null,
          latestDraftId: null,
          revisionNumber: 0
        });
        const draft = check(
          await admin.rpc('save_performance_draft', {
            p_payload: payload,
            p_expected_revision: null
          })
        );
        const published = check(
          await admin.rpc('publish_performance_revision', { p_revision_id: draft.revisionId })
        );
        check(
          await service
            .from('performance_automation_jobs')
            .update({
              status: 'completed',
              performance_id: published.id,
              last_error: '',
              updated_at: now.toISOString()
            })
            .eq('external_event_id', event.id)
        );
        result.published.push(published.id);
        catalog.performances.push(published);
        catalog.events.push(candidate.events[0]);
      } catch (error) {
        const needsReview = /requires manual review|identity changed|Existing event/.test(
          error.message
        );
        const job = dueJobs.find((j) => j.external_event_id === event.id);
        const attempts = (job?.attempts ?? 0) + 1;
        if (needsReview || attempts >= 3) result.reviewNeeded.push(post.id);
        retriedEvents.add(event.id);
        check(
          await service
            .from('performance_automation_jobs')
            .update({
              status: needsReview || attempts >= 3 ? 'review_needed' : 'pending',
              attempts,
              retry_at: new Date(
                now.getTime() + (attempts === 1 ? 24 : 72) * 3600000
              ).toISOString(),
              last_error: error.message
            })
            .eq('external_event_id', event.id)
        );
      }
    }
    const nextCursor = response.has_next_page !== false ? response.next_cursor : '';
    const more =
      nextCursor && nextCursor !== page.cursor && response.tweets.length > 0 && page.pages < 2;
    await saveState(
      'tweet_page',
      more ? { ...page, cursor: nextCursor, pages: page.pages + 1 } : {}
    );
    if (!more) {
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
        const attempts = job.attempts + 1;
        check(
          await service
            .from('performance_automation_jobs')
            .update({
              attempts,
              status: attempts >= 3 ? 'review_needed' : 'pending',
              retry_at: new Date(
                now.getTime() + (attempts === 1 ? 24 : 72) * 3600000
              ).toISOString(),
              last_error: nextCursor
                ? 'Collection page cap reached; review remaining posts'
                : 'No unambiguous member setlist found'
            })
            .eq('external_event_id', job.external_event_id)
        );
      }
    }
    result.status = result.reviewNeeded.length ? 'partial' : 'completed';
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

async function archiveImagePost(service, post, extraction) {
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
