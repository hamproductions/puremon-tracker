import path from 'node:path';
import { args, hash, mergeArchivedPost, paidRequest, privateDir, readJson, readSecret, root, usageSummary, withLock, writeJson } from './state.mjs';

const options = args();
function mediaUrls(tweet) {
  const media = tweet.extendedEntities?.media ?? tweet.extended_entities?.media ?? tweet.media?.photos ?? [];
  return media.filter(item => !item.type || item.type === 'photo').map(item => item.media_url_https ?? item.media_url ?? item.url).filter(url => typeof url === 'string' && /^https:\/\/pbs\.twimg\.com\//.test(url));
}

await withLock('member-context', async () => {
  const accounts = (await readJson(path.join(root, 'data/performances/accounts.json'), {})).accounts.filter(account => account.enabled !== false && account.userId);
  const posts = Object.values(await readJson(path.join(privateDir, 'posts.json'), {}));
  const reviewed = new Set((await readJson(path.join(root, 'data/performances/reviewed-matches.json'), [])).map(match => match.postId));
  const cacheFile = path.join(privateDir, 'context-windows.json');
  const cache = await readJson(cacheFile, {});
  const queried = new Set(Object.values(cache).flatMap(batch => batch.windows.map(window => window.postId)));
  const pending = posts.filter(post => !reviewed.has(post.id) && !queried.has(post.id));
  const contextsFile = path.join(privateDir, 'context-posts.json');
  const contexts = await readJson(contextsFile, {});
  const explicitIds = options['post-ids'] ? String(options['post-ids']).split(',').map(id => id.trim()).filter(Boolean) : null;
  if (explicitIds && (explicitIds.some(id => !/^\d+$/.test(id)) || new Set(explicitIds).size !== explicitIds.length)) throw new Error('--post-ids must be unique comma-separated numeric post IDs.');
  const supportingIds = options['supporting-member-ids'] ? String(options['supporting-member-ids']).split(',').map(id => id.trim()) : null;
  if (supportingIds && (!explicitIds?.length || options['reply-parents'] || options['resume-hash'] || new Set(supportingIds).size !== supportingIds.length || supportingIds.some(id => !accounts.some(account => account.memberId === id && account.source)))) throw new Error('--supporting-member-ids requires explicit setlist posts and unique verified member IDs.');
  if (options['resume-hash']) {
    if (explicitIds || options['reply-parents']) throw new Error('--resume-hash cannot be combined with a new context selection.');
    const id = String(options['resume-hash']);
    const batch = /^[a-f0-9]{64}$/.test(id) && cache[id];
    if (!batch || hash(batch.query) !== id || !batch.windows?.length) throw new Error('Unknown or invalid cached context query.');
    for (const window of batch.windows) {
      const anchor = posts.find(post => post.id === window.postId);
      if (!anchor || String(anchor.authorId) !== (window.anchorAuthorId ?? window.authorId) || !accounts.some(account => String(account.userId) === window.authorId && account.handle === window.handle)) throw new Error('Cached context window requires its verified original author.');
    }
    if (batch.complete) {
      console.log(JSON.stringify({ requests: 0, queryHash: id, complete: true, usage: await usageSummary() }));
      return;
    }
    const cursor = batch.nextCursor;
    if (!cursor || batch.pages?.some(page => page.cursor === cursor)) throw new Error('Cached pagination cursor is missing or already consumed; no request sent.');
    const endpoint = '/twitter/tweet/advanced_search';
    const params = { query: batch.query, queryType: 'Latest', cursor };
    const requestHash = hash(JSON.stringify({ endpoint, params }));
    const ledger = await readJson(path.join(privateDir, 'ledger.json'), { requests: [] });
    if (ledger.requests.some(request => request.queryHash === requestHash && request.status !== 'complete')) throw new Error('Prior pagination charge is unresolved; no repeat request sent.');
    const prior = ledger.requests.find(request => request.queryHash === requestHash && request.status === 'complete');
    const retained = prior?.responseFile ? await readJson(path.join(privateDir, prior.responseFile), null) : null;
    if (prior && (!retained || hash(JSON.stringify(retained.data)) !== prior.responseHash)) throw new Error('Retained pagination response is missing or changed; no request sent.');
    const data = retained?.data ?? await paidRequest(endpoint, params, await readSecret(options['env-file'], ['TWITTERAPI_IO_API_KEY', 'TWEETAPI_IO_API_KEY']), 300);
    if (!Array.isArray(data.tweets)) throw new Error('Provider returned no context tweet array.');
    const accepted = [];
    for (const tweet of data.tweets) {
      const authorId = String(tweet.author?.id);
      const time = Date.parse(tweet.createdAt) / 1000;
      const related = batch.windows.filter(window => window.authorId === authorId && time >= window.since && time < window.until);
      if (!related.length || tweet.retweeted_tweet || tweet.isRetweet || !/^\d+$/.test(String(tweet.id)) || !tweet.text || tweet.text.includes('#ピュアモンセトリ')) continue;
      const account = accounts.find(account => String(account.userId) === authorId);
      const post = { id: String(tweet.id), memberId: account.memberId, authorId, handle: account.handle, text: tweet.text, postedAt: new Date(tweet.createdAt).toISOString(), url: `https://x.com/${account.handle}/status/${tweet.id}`, mediaUrls: mediaUrls(tweet), quotedPostId: tweet.quoted_tweet?.id ?? null, inReplyToId: tweet.inReplyToId ?? null, fetchedAt: new Date().toISOString(), relatedSetlistPostIds: related.map(window => window.postId) };
      contexts[post.id] = mergeArchivedPost(contexts[post.id], post);
      accepted.push(post.id);
    }
    batch.pages = [...(batch.pages ?? []), { cursor, returned: data.tweets.length, acceptedIds: accepted, fetchedAt: new Date().toISOString() }];
    batch.acceptedIds = [...new Set([...batch.acceptedIds, ...accepted])];
    batch.returned += data.tweets.length;
    batch.complete = data.has_next_page === false;
    batch.nextCursor = data.next_cursor ?? '';
    batch.lastCheckedAt = new Date().toISOString();
    await writeJson(contextsFile, contexts);
    await writeJson(cacheFile, cache);
    console.log(JSON.stringify({ requests: retained ? 0 : 1, queryHash: id, returned: data.tweets.length, accepted: accepted.length, complete: batch.complete, usage: await usageSummary() }));
    return;
  }
  if (options['reply-parents']) {
    if (!explicitIds?.length) throw new Error('--reply-parents requires explicit --post-ids.');
    const postsById = new Map(posts.map(post => [post.id, post]));
    const parentRefs = new Map();
    let contextUpdated = false;
    for (const anchorId of explicitIds) {
      const anchor = postsById.get(anchorId);
      if (!anchor) throw new Error(`Unknown setlist post ID: ${anchorId}`);
      if (!/^\d+$/.test(String(anchor.inReplyToId))) continue;
      const authorId = String(anchor.authorId);
      const account = accounts.find(item => String(item.userId) === authorId);
      if (!account || !/^\d+$/.test(authorId)) throw new Error('Reply-parent lookup requires a verified original author.');
      const cached = postsById.get(anchor.inReplyToId) ?? contexts[anchor.inReplyToId];
      if (cached) {
        if (String(cached.authorId) !== authorId) throw new Error(`Cached reply parent author mismatch: ${anchor.inReplyToId}`);
        if (contexts[anchor.inReplyToId]) {
          const related = new Set(contexts[anchor.inReplyToId].relatedSetlistPostIds ?? []);
          related.add(anchorId);
          contexts[anchor.inReplyToId].relatedSetlistPostIds = [...related];
          contextUpdated = true;
        }
        continue;
      }
      const existing = parentRefs.get(anchor.inReplyToId);
      if (existing && existing.authorId !== authorId) throw new Error(`Reply parent has conflicting verified authors: ${anchor.inReplyToId}`);
      const ref = existing ?? { parentId: anchor.inReplyToId, authorId, handle: account.handle, memberId: account.memberId, relatedSetlistPostIds: [] };
      ref.relatedSetlistPostIds.push(anchorId);
      parentRefs.set(anchor.inReplyToId, ref);
    }
    const parents = [...parentRefs.values()];
    if (!parents.length) {
      if (contextUpdated) await writeJson(contextsFile, contexts);
      console.log(JSON.stringify({ requests: 0, requestedParents: 0, cachedParents: explicitIds.length, contextPosts: Object.keys(contexts).length, usage: await usageSummary() }));
      return;
    }
    if (parents.length > 50) throw new Error('Reply-parent lookup exceeds the 50-ID batch limit.');
    const params = { tweet_ids: parents.map(parent => parent.parentId).join(',') };
    const queryHash = hash(JSON.stringify({ endpoint: '/twitter/tweets', params }));
    const lookupFile = path.join(privateDir, 'context-parent-lookups.json');
    const lookups = await readJson(lookupFile, {});
    if (lookups[queryHash]) {
      if (contextUpdated) await writeJson(contextsFile, contexts);
      console.log(JSON.stringify({ requests: 0, queryHash, requestedParents: parents.length, cachedLookup: true, contextPosts: Object.keys(contexts).length, usage: await usageSummary() }));
      return;
    }
    const key = await readSecret(options['env-file'], ['TWITTERAPI_IO_API_KEY', 'TWEETAPI_IO_API_KEY']);
    const data = await paidRequest('/twitter/tweets', params, key, 300);
    if (!Array.isArray(data.tweets)) throw new Error('Provider returned no reply-parent tweet array.');
    const expected = new Map(parents.map(parent => [parent.parentId, parent]));
    const accepted = [];
    for (const tweet of data.tweets) {
      const id = String(tweet.id);
      const parent = expected.get(id);
      const authorId = String(tweet.author?.id);
      if (!parent || authorId !== parent.authorId || tweet.retweeted_tweet || tweet.isRetweet || !/^\d+$/.test(id) || !tweet.text || !Number.isFinite(Date.parse(tweet.createdAt))) continue;
      contexts[id] = mergeArchivedPost(contexts[id], { id, memberId: parent.memberId, authorId, handle: parent.handle, text: tweet.text, postedAt: new Date(tweet.createdAt).toISOString(), url: `https://x.com/${parent.handle}/status/${id}`, mediaUrls: mediaUrls(tweet), quotedPostId: tweet.quoted_tweet?.id ?? null, inReplyToId: tweet.inReplyToId ?? null, fetchedAt: new Date().toISOString(), relatedSetlistPostIds: parent.relatedSetlistPostIds });
      accepted.push(id);
    }
    lookups[queryHash] = { queryHash, endpoint: '/twitter/tweets', requestedIds: parents.map(parent => parent.parentId), expectedAuthors: parents.map(({ parentId, authorId, handle, relatedSetlistPostIds }) => ({ parentId, authorId, handle, relatedSetlistPostIds })), acceptedIds: accepted, missingIds: parents.map(parent => parent.parentId).filter(id => !accepted.includes(id)), returned: data.tweets.length, status: data.status ?? null, fetchedAt: new Date().toISOString() };
    await writeJson(contextsFile, contexts);
    await writeJson(lookupFile, lookups);
    console.log(JSON.stringify({ requests: 1, queryHash, requestedParents: parents.length, returned: data.tweets.length, accepted: accepted.length, missing: lookups[queryHash].missingIds, contextPosts: Object.keys(contexts).length, usage: await usageSummary() }));
    return;
  }
  const maximum = Number(options['max-batches'] ?? 1);
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 20) throw new Error('--max-batches must be 1 through 20.');
  const windowHours = Number(options['window-hours'] ?? 0.5);
  if (!Number.isFinite(windowHours) || windowHours <= 0 || windowHours > 24) throw new Error('--window-hours must be greater than 0 and at most 24.');
  let batches;
  if (explicitIds) {
    const byId = new Map(posts.map(post => [post.id, post]));
    const selected = explicitIds.map(id => {
      const post = byId.get(id);
      if (!post) throw new Error(`Unknown setlist post ID: ${id}`);
      if (reviewed.has(id)) throw new Error(`Setlist post is already reviewed: ${id}`);
      return post;
    });
    const groups = new Map();
    for (const post of selected) {
      const account = accounts.find(item => String(item.userId) === String(post.authorId));
      if (!account || !/^\d+$/.test(String(account.userId))) throw new Error('Context query requires a verified original author.');
      if (!groups.has(String(account.userId))) groups.set(String(account.userId), []);
      groups.get(String(account.userId)).push(post);
    }
    batches = [...groups.values()];
  } else {
    batches = [];
    for (let offset = 0; offset < pending.length; offset += 6) batches.push(pending.slice(offset, offset + 6));
  }
  const halfWindowSeconds = Math.round(windowHours * 3600);
  let requests = 0;
  for (const batch of batches) {
    if (requests >= maximum) break;
    const windows = batch.flatMap(post => {
      const account = accounts.find(account => String(account.userId) === String(post.authorId));
      if (!account) throw new Error('Context query requires a verified original author.');
      const time = Math.floor(Date.parse(post.postedAt) / 1000);
      const selected = supportingIds ? accounts.filter(candidate => supportingIds.includes(candidate.memberId)) : [account];
      return selected.map(candidate => ({ postId: post.id, anchorAuthorId: String(account.userId), authorId: String(candidate.userId), handle: candidate.handle, since: time - halfWindowSeconds, until: time + halfWindowSeconds }));
    });
    const query = `(${windows.map(window => `(from:${window.handle} since_time:${window.since} until_time:${window.until})`).join(' OR ')}) -#ピュアモンセトリ -filter:replies${supportingIds ? ' -filter:retweets' : ''}`;
    if (query.length > 1024) throw new Error('Context query exceeds the conservative size limit.');
    const id = hash(query);
    if (cache[id]) continue;
    const key = await readSecret(options['env-file'], ['TWITTERAPI_IO_API_KEY', 'TWEETAPI_IO_API_KEY']);
    const data = await paidRequest('/twitter/tweet/advanced_search', { query, queryType: 'Latest' }, key, 300);
    if (!Array.isArray(data.tweets)) throw new Error('Provider returned no context tweet array.');
    const accepted = [];
    for (const tweet of data.tweets) {
      const authorId = String(tweet.author?.id);
      const time = Date.parse(tweet.createdAt) / 1000;
      const related = windows.filter(window => window.authorId === authorId && time >= window.since && time < window.until);
      if (!related.length || tweet.retweeted_tweet || tweet.isRetweet || !/^\d+$/.test(String(tweet.id)) || !tweet.text || tweet.text.includes('#ピュアモンセトリ')) continue;
      const account = accounts.find(account => String(account.userId) === authorId);
      const post = { id: String(tweet.id), memberId: account.memberId, authorId, handle: account.handle, text: tweet.text, postedAt: new Date(tweet.createdAt).toISOString(), url: `https://x.com/${account.handle}/status/${tweet.id}`, mediaUrls: mediaUrls(tweet), quotedPostId: tweet.quoted_tweet?.id ?? null, inReplyToId: tweet.inReplyToId ?? null, fetchedAt: new Date().toISOString(), relatedSetlistPostIds: related.map(window => window.postId) };
      contexts[post.id] = mergeArchivedPost(contexts[post.id], post);
      accepted.push(post.id);
    }
    cache[id] = { query, windows, acceptedIds: accepted, returned: data.tweets.length, complete: data.has_next_page === false, nextCursor: data.next_cursor ?? '', fetchedAt: new Date().toISOString() };
    await writeJson(contextsFile, contexts);
    await writeJson(cacheFile, cache);
    requests++;
    console.log(JSON.stringify({ queriedSetlists: windows.map(window => window.postId), returned: data.tweets.length, accepted: accepted.length, complete: cache[id].complete, usage: await usageSummary() }));
  }
  console.log(JSON.stringify({ requests, contextPosts: Object.keys(contexts).length, pendingSetlists: pending.length }));
});
