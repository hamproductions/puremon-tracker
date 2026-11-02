import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { privateDir, readJson, root } from './state.mjs';

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const options = isCli ? parseArgs(process.argv.slice(2)) : {};
const supportedOptions = new Set([
  'accounts',
  'posts',
  'apply',
  'url',
  'live-project-ref',
  'service-key-env'
]);
for (const name of Object.keys(options)) {
  if (!supportedOptions.has(name)) throw new Error(`Unsupported option: --${name}`);
}

const UUID_NAMESPACE = Buffer.from('cddbeeb8340a5efb9b7a65af08e2bde1', 'hex');

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith('--')) throw new Error(`Unexpected argument: ${token}`);
    const name = token.slice(2);
    if (parsed[name] !== undefined) throw new Error(`Option supplied more than once: --${name}`);
    const value = argv[index + 1];
    parsed[name] = !value || value.startsWith('--') ? true : argv[++index];
  }
  return parsed;
}

function requiredString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required.`);
  return value;
}

function uuidFor(value) {
  const digest = createHash('sha256').update(value).digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

function accountUuid(userId) {
  const digest = createHash('sha1')
    .update(UUID_NAMESPACE)
    .update(`member-account:${userId}`)
    .digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])])
  );
}

function contentHash(post) {
  return createHash('sha256')
    .update(
      JSON.stringify(
        stable({
          id: post.id,
          authorId: post.authorId,
          text: post.text,
          postedAt: post.postedAt,
          url: post.url,
          mediaUrls: post.mediaUrls,
          quotedPostId: post.quotedPostId,
          inReplyToId: post.inReplyToId
        })
      )
    )
    .digest('hex');
}

function normalizeExtraction(extraction, post, sourceId) {
  if (
    !extraction ||
    extraction.postId !== post.id ||
    extraction.reviewStatus !== 'requires_event_match' ||
    extraction.textReviewed !== true
  ) {
    throw new Error(
      `Cached setlist extraction for post ${post.id} is missing or not text-reviewed.`
    );
  }
  if (
    !extraction.source ||
    extraction.source.id !== `tweet-${post.id}` ||
    extraction.source.kind !== 'tweet' ||
    extraction.source.url !== post.url ||
    extraction.source.authorMemberId !== post.memberId ||
    !Array.isArray(extraction.source.mediaUrls) ||
    JSON.stringify(extraction.source.mediaUrls) !== JSON.stringify(post.mediaUrls) ||
    new Date(extraction.source.postedAt).getTime() !== new Date(post.postedAt).getTime()
  ) {
    throw new Error(
      `Cached setlist extraction for post ${post.id} does not match its source post.`
    );
  }
  if (!Array.isArray(extraction.slots) || extraction.slots.length === 0)
    throw new Error(`Cached setlist extraction for post ${post.id} has no slots.`);
  const slots = extraction.slots.map((slot, slotIndex) => {
    if (
      typeof slot.label !== 'string' ||
      !Array.isArray(slot.entries) ||
      slot.entries.length === 0
    ) {
      throw new Error(
        `Cached setlist extraction for post ${post.id} has an invalid slot ${slotIndex}.`
      );
    }
    return {
      label: slot.label,
      entries: slot.entries.map((entry, entryIndex) => {
        if (
          !Number.isInteger(entry.position) ||
          entry.position < 1 ||
          typeof entry.rawTitle !== 'string' ||
          !['song', 'mc', 'se', 'interlude', 'unknown'].includes(entry.kind) ||
          !['full', 'half', 'one_chorus', 'short', 'other', 'unspecified'].includes(
            entry.lengthVariant
          ) ||
          !['original', 'cover', 'unknown'].includes(entry.coverStatus) ||
          !['main', 'encore', 'double_encore'].includes(entry.section)
        ) {
          throw new Error(
            `Cached setlist extraction for post ${post.id} has an invalid entry at slot ${slotIndex}, position ${entryIndex + 1}.`
          );
        }
        if (
          !Array.isArray(entry.memberIds) ||
          !Array.isArray(entry.artistIds) ||
          !Array.isArray(entry.evidence) ||
          entry.evidence.length === 0
        ) {
          throw new Error(
            `Cached setlist extraction for post ${post.id} has incomplete evidence or performer lists.`
          );
        }
        let memberScopes;
        if (entry.memberScopes !== undefined) {
          memberScopes = entry.memberScopes;
          if (!memberScopes || typeof memberScopes !== 'object' || Array.isArray(memberScopes))
            throw new Error(
              `Cached setlist extraction for post ${post.id} has invalid member scopes.`
            );
          for (const [memberId, scope] of Object.entries(memberScopes)) {
            if (
              !entry.memberIds.includes(memberId) ||
              typeof scope !== 'string' ||
              !scope.trim() ||
              Array.from(scope).length > 500
            ) {
              throw new Error(
                `Cached setlist extraction for post ${post.id} has an invalid member scope.`
              );
            }
          }
        }
        const evidence = entry.evidence.map((item) => {
          if (!item || item.sourceId !== extraction.source.id)
            throw new Error(
              `Cached setlist evidence for post ${post.id} references a different source.`
            );
          return { ...item, sourceId };
        });
        return {
          position: entry.position,
          kind: entry.kind,
          rawTitle: entry.rawTitle,
          lengthVariant: entry.lengthVariant,
          arrangement: typeof entry.arrangement === 'string' ? entry.arrangement : '',
          coverStatus: entry.coverStatus,
          section: entry.section,
          medleyGroup: entry.medleyGroup ?? '',
          memberIds: entry.memberIds,
          artistIds: entry.artistIds,
          ...(memberScopes !== undefined ? { memberScopes } : {}),
          ...(typeof entry.durationSeconds === 'number'
            ? { durationSeconds: entry.durationSeconds }
            : {}),
          originalArtist: typeof entry.originalArtist === 'string' ? entry.originalArtist : null,
          evidence
        };
      })
    };
  });
  return {
    slots,
    reviewStatus: extraction.reviewStatus,
    textReviewed: extraction.textReviewed,
    imageReviewed: extraction.imageReviewed === true,
    unresolved: Array.isArray(extraction.unresolved) ? extraction.unresolved : [],
    source: { ...extraction.source, id: sourceId }
  };
}

function safePostUrl(value, postId, handle) {
  let url;
  try {
    url = new URL(requiredString(value, `post ${postId} URL`));
  } catch {
    throw new Error(`post ${postId} URL must be an absolute HTTPS permalink.`);
  }
  if (
    url.protocol !== 'https:' ||
    !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(
      url.hostname.toLowerCase()
    ) ||
    url.username ||
    url.password ||
    url.pathname.match(/^\/([^/]+)\/status\/(\d+)\/?$/)?.[1].toLowerCase() !==
      handle.toLowerCase() ||
    url.pathname.match(/^\/([^/]+)\/status\/(\d+)\/?$/)?.[2] !== postId
  ) {
    throw new Error(`post ${postId} URL does not match its verified author and ID.`);
  }
}

function prepare(accountsConfig, postCache, extractionCache) {
  if (!accountsConfig || accountsConfig.version !== 1 || !Array.isArray(accountsConfig.accounts))
    throw new Error('Verified account configuration is missing or invalid.');
  if (!postCache || typeof postCache !== 'object' || Array.isArray(postCache))
    throw new Error('Cached posts must be a JSON object.');
  if (!Array.isArray(extractionCache))
    throw new Error('Cached setlist extractions must be a JSON array.');
  const extractionByPostId = new Map(extractionCache.map((item) => [item.postId, item]));
  if (extractionByPostId.size !== extractionCache.length)
    throw new Error('Cached setlist extractions contain duplicate post IDs.');
  const accountByUserId = new Map();
  for (const account of accountsConfig.accounts) {
    if (account.enabled === false) continue;
    if (!/^\d+$/.test(String(account.userId ?? '')) || !account.source) continue;
    if (accountByUserId.has(String(account.userId)))
      throw new Error(`Duplicate verified account user ID ${account.userId}.`);
    accountByUserId.set(String(account.userId), account);
  }
  const posts = [];
  const seenIds = new Set();
  for (const [key, post] of Object.entries(postCache)) {
    const postId = requiredString(post.id, `cached post ${key}.id`);
    if (postId !== key || !/^\d+$/.test(postId) || seenIds.has(postId))
      throw new Error(`Cached post ${key} has a non-canonical or duplicate ID.`);
    seenIds.add(postId);
    const account = accountByUserId.get(String(post.authorId));
    if (
      !account ||
      account.memberId !== post.memberId ||
      account.handle.toLowerCase() !== String(post.handle).toLowerCase()
    ) {
      throw new Error(
        `Cached post ${postId} does not match an immutable verified account mapping.`
      );
    }
    requiredString(post.text, `cached post ${postId}.text`);
    const postedAt = new Date(post.postedAt);
    const fetchedAt = new Date(post.fetchedAt);
    if (!Number.isFinite(postedAt.getTime()) || !Number.isFinite(fetchedAt.getTime()))
      throw new Error(`Cached post ${postId} has an invalid timestamp.`);
    if (
      !Array.isArray(post.mediaUrls) ||
      post.mediaUrls.some(
        (mediaUrl) => typeof mediaUrl !== 'string' || !/^https:\/\/pbs\.twimg\.com\//.test(mediaUrl)
      )
    ) {
      throw new Error(`Cached post ${postId} has an invalid media URL list.`);
    }
    safePostUrl(post.url, postId, account.handle);
    const extraction = normalizeExtraction(
      extractionByPostId.get(postId),
      post,
      uuidFor(`tweet-${postId}`)
    );
    posts.push({
      postId,
      post: {
        ...post,
        postedAt: postedAt.toISOString(),
        fetchedAt: fetchedAt.toISOString(),
        mediaUrls: post.mediaUrls
      },
      account,
      sourceId: uuidFor(`tweet-${postId}`),
      extraction
    });
  }
  for (const postId of extractionByPostId.keys())
    if (!seenIds.has(postId))
      throw new Error(`Cached setlist extraction ${postId} has no matching cached post.`);
  return {
    accounts: [...new Map(posts.map(({ account }) => [String(account.userId), account])).values()],
    posts
  };
}

function supabaseUrl(value, liveProjectRef) {
  let url;
  try {
    url = new URL(requiredString(value, '--url'));
  } catch {
    throw new Error('--url must be an explicit Supabase URL.');
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  ) {
    throw new Error('--url must not contain credentials, query, fragment, or a path.');
  }
  if (
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
  ) {
    if (liveProjectRef !== undefined)
      throw new Error('--live-project-ref cannot be used with a loopback URL.');
    return url.origin;
  }
  if (
    typeof liveProjectRef !== 'string' ||
    !/^[a-z0-9]{20}$/.test(liveProjectRef) ||
    url.protocol !== 'https:' ||
    url.hostname.toLowerCase() !== `${liveProjectRef}.supabase.co` ||
    url.port
  ) {
    throw new Error(
      'Non-loopback --apply requires --live-project-ref <20-char-ref> matching https://<ref>.supabase.co exactly.'
    );
  }
  return url.origin;
}

function envSecret(name) {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(name))
    throw new Error('--service-key-env must be an environment variable name.');
  const value = process.env[name];
  if (!value) throw new Error(`Missing service key environment variable ${name}.`);
  return value;
}

async function fetchRows(client, table, columns, field, values) {
  if (!values.length) return [];
  const { data, error } = await client.from(table).select(columns).in(field, values);
  if (error) throw new Error(`Could not inspect ${table}: ${error.message}`);
  return data ?? [];
}

function sameTimestamp(left, right) {
  return new Date(left).getTime() === new Date(right).getTime();
}

function validateExistingAccount(existing, incoming) {
  if (
    existing.id !== incoming.id ||
    existing.platform !== 'x' ||
    existing.platform_user_id !== incoming.platform_user_id ||
    existing.member_id !== incoming.member_id ||
    !existing.verified_at
  ) {
    throw new Error(
      `Existing X account ${incoming.platform_user_id} has a conflicting or unverified immutable mapping.`
    );
  }
}

async function apply({ accounts, posts }, url, serviceKey, verifiedAt) {
  const service = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const memberIds = [...new Set(accounts.map((account) => account.memberId))];
  const { data: members, error: memberError } = await service
    .from('members')
    .select('id')
    .in('id', memberIds);
  if (memberError) throw new Error(`Member preflight failed: ${memberError.message}`);
  const memberById = new Map((members ?? []).map((member) => [member.id, member]));
  for (const memberId of memberIds)
    if (!memberById.has(memberId)) throw new Error(`Unknown existing member ID: ${memberId}`);

  const accountRows = accounts.map((account) => ({
    id: accountUuid(account.userId),
    member_id: account.memberId,
    platform: 'x',
    platform_user_id: String(account.userId),
    verified_handles: [...new Set([account.handle, `@${account.handle}`])],
    verification_source: account.source,
    verified_by: null,
    verified_at: account.resolvedAt ?? `${verifiedAt}T00:00:00.000Z`,
    active_from: account.activeFrom ?? null,
    active_to: account.activeTo ?? null
  }));
  const accountIds = accountRows.map((row) => row.id);
  const platformUserIds = accountRows.map((row) => row.platform_user_id);
  const existingAccounts = await fetchRows(
    service,
    'performance_member_accounts',
    'id,member_id,platform,platform_user_id,verified_at',
    'platform_user_id',
    platformUserIds
  );
  const existingById = await fetchRows(
    service,
    'performance_member_accounts',
    'id,member_id,platform,platform_user_id,verified_at',
    'id',
    accountIds
  );
  const existingAccountByUserId = new Map(
    existingAccounts.map((row) => [row.platform_user_id, row])
  );
  const existingAccountById = new Map(existingById.map((row) => [row.id, row]));
  const accountIdByUserId = new Map();
  const missingAccounts = [];
  for (const row of accountRows) {
    const byUserId = existingAccountByUserId.get(row.platform_user_id);
    const byId = existingAccountById.get(row.id);
    if (byUserId && byId && byUserId.id !== byId.id)
      throw new Error(`Existing account rows disagree for platform user ${row.platform_user_id}.`);
    const existing = byUserId ?? byId;
    if (existing) {
      validateExistingAccount(existing, row);
      accountIdByUserId.set(row.platform_user_id, existing.id);
    } else {
      missingAccounts.push(row);
      accountIdByUserId.set(row.platform_user_id, row.id);
    }
  }

  const urls = [...new Set(posts.map(({ post }) => post.url))];
  const postIds = posts.map(({ postId }) => postId);
  const expectedSourceIds = [...new Set(posts.map(({ sourceId }) => sourceId))];
  const existingPosts = await fetchRows(
    service,
    'performance_source_posts',
    'post_id,source_id,member_account_id,author_user_id,raw_text,posted_at,content_hash',
    'post_id',
    postIds
  );
  const existingPostById = new Map(existingPosts.map((row) => [row.post_id, row]));
  const existingSourcesByUrl = await fetchRows(
    service,
    'performance_sources',
    'id,kind,url,title,author_member_id,posted_at,excerpt,media_urls',
    'url',
    urls
  );
  const existingSourcesById = await fetchRows(
    service,
    'performance_sources',
    'id,kind,url,title,author_member_id,posted_at,excerpt,media_urls',
    'id',
    expectedSourceIds
  );
  const sourceRowsById = new Map(existingSourcesById.map((row) => [row.id, row]));
  const sourceRowsByUrl = new Map();
  for (const row of existingSourcesByUrl) {
    const list = sourceRowsByUrl.get(row.url) ?? [];
    list.push(row);
    sourceRowsByUrl.set(row.url, list);
  }

  const sourceRows = [];
  const postRows = [];
  const seenSourceIds = new Set();
  const seenSourceUrls = new Set();
  for (const { postId, post, account, sourceId } of posts) {
    const existingPost = existingPostById.get(postId);
    const existingForUrl = sourceRowsByUrl.get(post.url) ?? [];
    if (existingForUrl.length > 1)
      throw new Error(
        `Multiple tweet source rows already use ${post.url}; refusing ambiguous source linking.`
      );
    const source = existingPost
      ? (sourceRowsById.get(existingPost.source_id) ?? existingForUrl[0])
      : (existingForUrl[0] ?? sourceRowsById.get(sourceId));
    const expectedSource = {
      id: source?.id ?? sourceId,
      kind: 'tweet',
      url: post.url,
      title: `Setlist by @${account.handle}`,
      author_member_id: account.memberId,
      posted_at: post.postedAt,
      excerpt: post.text,
      media_urls: post.mediaUrls
    };
    if (
      source &&
      (source.kind !== 'tweet' ||
        source.url !== post.url ||
        source.author_member_id !== account.memberId ||
        !sameTimestamp(source.posted_at, post.postedAt) ||
        JSON.stringify(source.media_urls) !== JSON.stringify(post.mediaUrls))
    ) {
      throw new Error(`Existing tweet source ${source.id} conflicts with cached post ${postId}.`);
    }
    if (existingPost) {
      const expectedHash = contentHash(post);
      if (
        existingPost.source_id !== expectedSource.id ||
        existingPost.member_account_id !== accountIdByUserId.get(String(account.userId)) ||
        existingPost.author_user_id !== String(account.userId) ||
        existingPost.raw_text !== post.text ||
        !sameTimestamp(existingPost.posted_at, post.postedAt) ||
        existingPost.content_hash !== expectedHash
      ) {
        throw new Error(
          `Existing cached post ${postId} conflicts with its verified author or content; refusing to overwrite.`
        );
      }
    } else {
      if (!source) {
        if (!seenSourceUrls.has(expectedSource.url)) sourceRows.push(expectedSource);
        seenSourceUrls.add(expectedSource.url);
      } else if (source.id !== expectedSource.id && !existingPost) {
        throw new Error(
          `Tweet source ${source.id} at ${post.url} differs from deterministic catalog ID ${sourceId}.`
        );
      }
      if (!seenSourceIds.has(expectedSource.id)) {
        postRows.push({
          post_id: postId,
          source_id: expectedSource.id,
          member_account_id: accountIdByUserId.get(String(account.userId)),
          author_user_id: String(account.userId),
          raw_text: post.text,
          raw_payload: post,
          author_handle: account.handle,
          reply_to_post_id: post.inReplyToId ?? null,
          quote_post_id: post.quotedPostId ?? null,
          posted_at: post.postedAt,
          fetched_at: post.fetchedAt,
          content_hash: contentHash(post)
        });
        seenSourceIds.add(expectedSource.id);
      }
    }
  }

  if (missingAccounts.length) {
    const { error } = await service.from('performance_member_accounts').insert(missingAccounts);
    if (error) throw new Error(`Verified account import failed: ${error.message}`);
  }
  if (sourceRows.length) {
    const { error } = await service.from('performance_sources').insert(sourceRows);
    if (error) throw new Error(`Tweet source import failed: ${error.message}`);
  }
  if (postRows.length) {
    const { error } = await service.from('performance_source_posts').insert(postRows);
    if (error) throw new Error(`Cached post import failed: ${error.message}`);
  }
  const extractionRows = posts.map(({ postId, post, extraction }) => {
    const quotes = [
      ...new Set(
        extraction.slots.flatMap((slot) =>
          slot.entries.flatMap((entry) =>
            entry.evidence
              .map((item) => item.quote)
              .filter((quote) => typeof quote === 'string' && quote.length)
          )
        )
      )
    ];
    return {
      id: uuidFor(`performance-inbox-extraction:${postId}`),
      source_post_id: postId,
      input_hash: createHash('sha256')
        .update(JSON.stringify(stable({ postHash: contentHash(post), extraction })))
        .digest('hex'),
      extractor_version: 'performance-inbox-v1',
      transcription: quotes.join('\n'),
      candidates: extraction,
      unresolved_fields: extraction.unresolved,
      created_at: new Date().toISOString()
    };
  });
  const existingExtractions = await fetchRows(
    service,
    'performance_extractions',
    'id,source_post_id,extractor_version',
    'id',
    extractionRows.map((row) => row.id)
  );
  const extractionById = new Map(existingExtractions.map((row) => [row.id, row]));
  for (const row of extractionRows) {
    const existing = extractionById.get(row.id);
    if (
      existing &&
      (existing.source_post_id !== row.source_post_id ||
        existing.extractor_version !== row.extractor_version)
    ) {
      throw new Error(`Existing extraction ID ${row.id} belongs to a different source post.`);
    }
  }
  if (extractionRows.length) {
    const { error } = await service
      .from('performance_extractions')
      .upsert(extractionRows, { onConflict: 'id' });
    if (error) throw new Error(`Cached setlist extraction import failed: ${error.message}`);
  }
  return {
    verifiedAccounts: accounts.length,
    cachedPosts: posts.length,
    extractedSlots: posts.reduce((count, { extraction }) => count + extraction.slots.length, 0),
    extractedEntries: posts.reduce(
      (count, { extraction }) =>
        count + extraction.slots.reduce((slotCount, slot) => slotCount + slot.entries.length, 0),
      0
    ),
    insertedAccounts: missingAccounts.length,
    insertedSources: sourceRows.length,
    insertedPosts: postRows.length,
    savedExtractions: extractionRows.length,
    assignedToEventOrPerformance: 0,
    publishedPerformances: 0
  };
}

export { prepare as prepareInbox, apply as applyInbox };

if (isCli) {
  const accountsFile = options.accounts
    ? path.resolve(root, options.accounts)
    : path.join(root, 'data/performances/accounts.json');
  const postsFile = options.posts
    ? path.resolve(root, options.posts)
    : path.join(privateDir, 'posts.json');
  const extractionsFile = path.join(privateDir, 'extracted.json');
  const accountsConfig = await readJson(accountsFile, null);
  const postCache = await readJson(postsFile, null);
  const extractionCache = await readJson(extractionsFile, null);
  if (!accountsConfig || !postCache || !extractionCache)
    throw new Error(
      'Account configuration, cached post, or extracted setlist file could not be read.'
    );
  const prepared = prepare(accountsConfig, postCache, extractionCache);
  if (options.apply !== undefined && options.apply !== true)
    throw new Error('--apply does not take a value.');
  if (options['live-project-ref'] !== undefined && !options.apply)
    throw new Error('--live-project-ref requires --apply.');
  if (!options.apply) {
    process.stdout.write(
      `${JSON.stringify({ mode: 'validate-dry-run', verifiedAccounts: prepared.accounts.length, cachedPosts: prepared.posts.length, sourceRows: prepared.posts.length, extractedSlots: prepared.posts.reduce((count, item) => count + item.extraction.slots.length, 0), extractedEntries: prepared.posts.reduce((count, item) => count + item.extraction.slots.reduce((slotCount, slot) => slotCount + slot.entries.length, 0), 0), writes: false, network: false, assignedToEventOrPerformance: 0, publishedPerformances: 0 })}\n`
    );
  } else {
    const url = supabaseUrl(options.url, options['live-project-ref']);
    const envName = String(options['service-key-env'] ?? 'SUPABASE_SERVICE_ROLE_KEY');
    const serviceKey = envSecret(envName);
    const result = await apply(prepared, url, serviceKey, accountsConfig.verifiedAt);
    process.stdout.write(
      `${JSON.stringify({ mode: url.startsWith('https://') ? 'live-apply' : 'local-apply', url, ...result })}\n`
    );
  }
}
