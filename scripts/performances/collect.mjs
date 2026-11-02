import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { args, hash, mergeArchivedPost, paidRequest, privateDir, readJson, readSecret, root, usageSummary, withLock, writeJson } from './state.mjs';

const options = args();
const accountsFile = path.join(root, 'data/performances/accounts.json');

async function resolveAccounts(config, key) {
  for (const account of config.accounts) {
    if (account.userId || account.enabled === false) continue;
    const data = await paidRequest('/twitter/user/info', { userName: account.handle }, key, 18);
    const user = data.data ?? data.user ?? data;
    if (!/^\d+$/.test(String(user.id)) || String(user.userName).toLowerCase() !== account.handle.toLowerCase()) {
      account.enabled = false;
      account.verificationStatus = 'provider_identity_unavailable';
      await writeJson(accountsFile, config);
      process.stdout.write(`Account held for review: ${account.name} @${account.handle}\n`);
      continue;
    }
    account.userId = String(user.id);
    account.resolvedAt = new Date().toISOString();
    await writeJson(accountsFile, config);
    process.stdout.write(`Verified account: ${account.name} @${account.handle}\n`);
  }
}

function ownImages(tweet) {
  const media = tweet.extendedEntities?.media ?? tweet.extended_entities?.media ?? tweet.media?.photos ?? [];
  return media.filter((item) => !item.type || item.type === 'photo').map((item) => item.media_url_https ?? item.media_url ?? item.url).filter((url) => typeof url === 'string' && /^https:\/\/pbs\.twimg\.com\//.test(url));
}

async function collect(config, key) {
  config = { ...config, accounts: config.accounts.filter((account) => account.enabled !== false) };
  if (options['member-ids']) {
    const requested = String(options['member-ids']).split(',').map(id => id.trim());
    if (requested.some(id => !/^[a-z0-9-]+$/.test(id)) || new Set(requested).size !== requested.length || requested.some(id => !config.accounts.some(account => account.memberId === id))) throw new Error('--member-ids requires unique enabled member IDs.');
    config.accounts = config.accounts.filter(account => requested.includes(account.memberId));
  }
  if (!config.accounts.length || config.accounts.some((account) => !account.userId || !account.source)) throw new Error('Every enabled account needs a verified source and immutable user ID. Resolve accounts first.');
  const coverageFile = path.join(privateDir, 'coverage.json');
  const coverage = await readJson(coverageFile, {});
  const previous = options.coverage ? coverage[options.coverage] : null;
  if (options.coverage && !previous) throw new Error('Unknown coverage checkpoint.');
  const since = previous?.since ?? options.since ?? '2025-10-17T00:00:00+09:00';
  const until = previous?.until ?? options.until ?? new Date().toISOString();
  const start = Math.floor(new Date(since).getTime() / 1000);
  const end = Math.floor(new Date(until).getTime() / 1000);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error('Invalid collection date window.');
  const authorClause = config.accounts.map((account) => `from:${account.handle}`).join(' OR ');
  const query = `#ピュアモンセトリ (${authorClause}) since_time:${start} until_time:${end}`;
  if (query.length > 1024) throw new Error('Author query exceeds the conservative limit; split the verified allowlist explicitly.');
  const keyHash = hash(JSON.stringify({ query, accounts: config.accounts.map(({ userId }) => userId) }));
  const state = coverage[keyHash] ?? { query, since, until, cursor: '', complete: false, pages: 0, postIds: [] };
  if (state.complete) return { complete: true, cached: true, pages: state.pages, posts: state.postIds.length };
  const maximumPages = Number(options['max-pages'] ?? 1);
  if (!Number.isInteger(maximumPages) || maximumPages < 1 || maximumPages > 50) throw new Error('--max-pages must be 1 through 50.');
  const permittedIds = new Map(config.accounts.map((account) => [account.userId, account]));
  const postFile = path.join(privateDir, 'posts.json');
  const posts = await readJson(postFile, {});
  for (let page = 0; page < maximumPages; page++) {
    const cursor = state.cursor;
    const data = await paidRequest('/twitter/tweet/advanced_search', { query, queryType: 'Latest', cursor }, key, 300);
    if (!Array.isArray(data.tweets)) throw new Error('Provider returned no tweet array; coverage remains incomplete.');
    let accepted = 0;
    for (const tweet of data.tweets) {
      const account = permittedIds.get(String(tweet.author?.id));
      if (!account || tweet.retweeted_tweet || tweet.isRetweet || !/^\d+$/.test(String(tweet.id))) continue;
      const posted = new Date(tweet.createdAt).getTime() / 1000;
      if (!Number.isFinite(posted) || posted < start || posted >= end || !tweet.text?.includes('#ピュアモンセトリ')) continue;
      const post = { id: String(tweet.id), memberId: account.memberId, authorId: String(tweet.author.id), handle: account.handle, text: tweet.text, postedAt: new Date(tweet.createdAt).toISOString(), url: `https://x.com/${account.handle}/status/${tweet.id}`, mediaUrls: ownImages(tweet), quotedPostId: tweet.quoted_tweet?.id ?? null, inReplyToId: tweet.inReplyToId ?? null, fetchedAt: new Date().toISOString() };
      if (!posts[post.id]) accepted++;
      posts[post.id] = mergeArchivedPost(posts[post.id], post);
      if (!state.postIds.includes(post.id)) state.postIds.push(post.id);
    }
    state.pages++;
    state.updatedAt = new Date().toISOString();
    state.complete = data.has_next_page === false;
    state.cursor = data.next_cursor ?? '';
    coverage[keyHash] = state;
    await writeJson(postFile, posts);
    await writeJson(coverageFile, coverage);
    process.stdout.write(`${JSON.stringify({ page: state.pages, returned: data.tweets.length, newlyAccepted: accepted, acceptedTotal: state.postIds.length, complete: state.complete, usage: await usageSummary() })}\n`);
    if (state.complete) break;
    if (!state.cursor || state.cursor === cursor || data.tweets.length === 0 || accepted === 0) {
      state.stopReason = 'no_progress';
      await writeJson(coverageFile, coverage);
      break;
    }
  }
  return { coverageId: keyHash, complete: state.complete, pages: state.pages, posts: state.postIds.length, cursorAvailable: Boolean(state.cursor) };
}

async function downloadMedia() {
  const posts = await readJson(path.join(privateDir, 'posts.json'), {});
  const mediaDir = path.join(privateDir, 'media');
  await mkdir(mediaDir, { recursive: true });
  const selected = options.post ? [posts[options.post]].filter(Boolean) : Object.values(posts);
  const limit = Number(options.limit ?? 4);
  let downloaded = 0;
  for (const post of selected) {
    for (let index = 0; index < post.mediaUrls.length; index++) {
      if (downloaded >= limit) return { downloaded };
      const file = path.join(mediaDir, `${post.id}-${index}.jpg`);
      const { stat } = await import('node:fs/promises');
      if (await stat(file).catch(() => null)) continue;
      const response = await fetch(post.mediaUrls[index], { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`Image download failed with HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 15000000) throw new Error('Image exceeds the 15MB safety limit.');
      await writeFile(file, bytes, { mode: 0o600 });
      downloaded++;
      process.stdout.write(`Cached image ${path.relative(root, file)}\n`);
    }
  }
  return { downloaded };
}

try {
  const result = await withLock('collector', async () => {
    if (options.media) return downloadMedia();
    if (options.usage) return usageSummary();
    const config = await readJson(accountsFile, null);
    if (!config) throw new Error('Verified account configuration is missing.');
    const key = await readSecret(options['env-file'], ['TWITTERAPI_IO_API_KEY', 'TWEETAPI_IO_API_KEY']);
    if (options.resolve) {
      await resolveAccounts(config, key);
      return usageSummary();
    }
    return collect(config, key);
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
