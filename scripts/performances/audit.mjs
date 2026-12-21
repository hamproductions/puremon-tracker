import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { args, hash, privateDir, readJson, root, usageSummary, writeJson } from './state.mjs';
import { DEBUT_SONG_TITLES } from '../../src/features/performances/entryTags.ts';

const options = args();
for (const key of Object.keys(options)) if (!['published', 'offline'].includes(key)) throw new Error(`Unsupported option: --${key}`);
const publishedFile = options.published ? path.resolve(root, options.published) : null;
const [posts, extracted, reviewed, accountConfig, contexts, catalog, resolutions, unresolvedReviews, coverage, live] = await Promise.all([
  readJson(path.join(privateDir, 'posts.json'), {}),
  readJson(path.join(privateDir, 'extracted.json'), []),
  readJson(path.join(root, 'data/performances/reviewed-matches.json'), []),
  readJson(path.join(root, 'data/performances/accounts.json'), { accounts: [] }),
  readJson(path.join(privateDir, 'context-posts.json'), {}),
  readJson(path.join(root, 'public/performances/catalog.json'), null),
  readJson(path.join(root, 'data/performances/song-resolutions.json'), { aliases: [] }),
  readJson(path.join(root, 'data/performances/unresolved-slots.json'), []),
  readJson(path.join(privateDir, 'coverage.json'), {}),
  publishedFile ? readJson(publishedFile, null) : null
]);
if (!catalog || (publishedFile && !live)) throw new Error('Required generated or published catalog is missing.');
const setlistReviews = await readJson(path.join(root, 'data/performances/setlist-reviews.json'), { posts: {} });
const imageTranscriptions = await readJson(path.join(root, 'data/performances/image-transcriptions.json'), {});
const manualEntries = await readJson(path.join(root, 'data/performances/manual-entry-reviews.json'), { eventProgramReviews: [] });
const uuid = (value) => {
  const h = hash(value);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([, item]) => item != null).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)])) : value;
const digest = (value) => hash(JSON.stringify(stable(value)));
const sorted = (values = []) => [...values].sort();
const evidenceKey = (items = []) => [...items].sort((a, b) => digest(a).localeCompare(digest(b)));
const semantic = (p) => ({
  eventId: p.eventId, label: p.label, scheduledStart: p.scheduledStart, scheduledEnd: p.scheduledEnd,
  stageVenueName: p.stageVenueName, durationMinutes: p.durationMinutes, durationBasis: p.durationBasis,
  completeness: p.completeness, manualSetlist: p.manualSetlist, notes: p.notes, sourceIds: sorted(p.sourceIds), sourceSlots: evidenceKey(p.sourceSlots), evidence: evidenceKey(p.evidence),
  entries: [...p.entries].sort((a, b) => a.position - b.position).map((e) => ({ ...e, tags: sorted(e.tags), memberIds: sorted(e.memberIds), artistIds: sorted(e.artistIds), evidence: evidenceKey(e.evidence) })),
  participation: [...p.participation].sort((a, b) => a.memberId.localeCompare(b.memberId)).map((m) => ({ ...m, evidence: evidenceKey(m.evidence) }))
});
const errors = [];
const warnings = [];
const check = (condition, message) => { if (!condition) errors.push(message); };
const enabledAccounts = accountConfig.accounts.filter((a) => a.enabled !== false && /^\d+$/.test(String(a.userId ?? '')) && a.source);
const accountByMember = new Map(enabledAccounts.map((a) => [a.memberId, a]));
const authorValid = (p, memberId) => Boolean(p && accountByMember.has(memberId) && p.memberId === memberId && String(p.authorId) === String(accountByMember.get(memberId).userId));
const sources = new Map(catalog.sources.map((s) => [s.id, s]));
const events = new Map(catalog.events.map((e) => [e.id, e]));
const songs = new Map(catalog.songs.map((s) => [s.id, s]));
const artists = new Set(catalog.artists.map((a) => a.id));
const members = new Set(catalog.members.map((m) => m.id));
const performances = new Map(catalog.performances.map((p) => [p.id, p]));
const matches = new Map(reviewed.map((m) => [`${m.postId}:${m.slotIndex ?? 0}`, m]));
const unresolvedByKey = new Map(unresolvedReviews.map((s) => [`${s.postId}:${s.slotIndex}`, s]));
const aliases = new Map(resolutions.aliases.map((a) => [a.rawTitle, a.canonicalTitle]));
const slots = extracted.flatMap((post) => post.slots.map((slot, index) => ({ post, slot, index, key: `${post.postId}:${index}` })));
check(new Set(slots.map((s) => s.key)).size === slots.length, 'Duplicate extracted slot identity.');
check(matches.size === reviewed.length, 'Duplicate reviewed slot identity.');
check(performances.size === catalog.performances.length, 'Duplicate generated performance ID.');
for (const source of catalog.sources.filter((s) => s.kind === 'tweet')) {
  const id = source.url.match(/\/status\/(\d+)/)?.[1];
  check(authorValid(posts[id] ?? contexts[id], source.authorMemberId), `Unverified immutable author ID for source ${source.id}.`);
}
const reviewedImages = new Set();
for (const [postId, review] of Object.entries(setlistReviews.posts)) {
  if (review.medium !== 'image') continue;
  const transcription = imageTranscriptions[postId];
  let valid = false;
  try {
    const bytes = await readFile(path.join(privateDir, 'media', `${postId}-0.jpg`));
    valid = Boolean(review.reviewed && transcription?.reviewed && hash(bytes) === review.imageHash && hash(JSON.stringify(transcription.lines)) === review.transcriptionHash);
  } catch {
    valid = false;
  }
  check(valid, `Missing or changed reviewed image/transcription for ${postId}.`);
  if (valid) reviewedImages.add(postId);
}
const citationValid = (evidence, sourceIds) => {
  const source = sources.get(evidence?.sourceId);
  if (source && sourceIds.includes(source.id) && evidence.fieldPath === 'costumes' && !evidence.quote)
    return Number.isInteger(evidence.mediaIndex) && evidence.mediaIndex >= 0 && Boolean(source.mediaUrls?.[evidence.mediaIndex]);
  if (!evidence?.quote || !source || !sourceIds.includes(source.id)) return false;
  if (evidence.mediaIndex == null) return `${source.title}\n${source.excerpt ?? ''}`.includes(evidence.quote);
  const postId = source.url.match(/\/status\/(\d+)/)?.[1];
  if (source.kind !== 'tweet' || evidence.mediaIndex !== 0 || !reviewedImages.has(postId)) return false;
  const transcription = imageTranscriptions[postId];
  return [...transcription.lines, transcription.singerEvidence?.quote ?? ''].some((line) => line.includes(evidence.quote));
};
const rows = slots.map(({ post, slot, index, key }) => {
  check(authorValid(posts[post.postId], post.source.authorMemberId), `Invalid cached author for ${key}.`);
  const match = matches.get(key);
  const performance = match && performances.get(uuid(`performance:${post.postId}:${index}`));
  const event = performance && events.get(performance.eventId);
  const unresolved = unresolvedByKey.get(key);
  const sourceReview = setlistReviews.posts[post.postId];
  const slotReview = sourceReview?.slots.find((review) => review.slotIndex === index);
  const completenessReviewed = Boolean(sourceReview?.reviewed && slotReview && sourceReview.sourceTextHash === hash(posts[post.postId].text) && slotReview.entryHash === hash(JSON.stringify(slot.entries.map((entry) => [entry.position, entry.rawTitle, entry.kind]))));
  if (slotReview) check(completenessReviewed, `Stale completeness review for ${key}.`);
  for (const entry of slot.entries) for (const evidence of entry.evidence ?? []) {
    check(evidence.sourceId === post.source.id || Object.values(contexts).some((c) => `tweet-${c.id}` === evidence.sourceId && authorValid(c, c.memberId)), `Invalid extracted evidence source for ${key}.`);
    check(evidence.mediaIndex == null || !evidence.quote.includes('|'), `Parser separator quoted as image text for ${key}.`);
  }
  if (match) {
    check(match.reviewed === true && Boolean(match.matchBasis), `Review basis absent for ${key}.`);
    check(Boolean(performance && event), `Generated performance missing for ${key}.`);
    check(event?.eventernoteUrl === `https://www.eventernote.com/events/${match.eventernoteId}`, `Event identity differs for ${key}.`);
    for (const id of match.contextPostIds ?? []) check(authorValid(contexts[id], contexts[id]?.memberId), `Unverified context ${id} for ${key}.`);
  }
  if (performance) {
    const program = manualEntries.eventProgramReviews?.find((review) => review.performanceId === performance.id && review.reviewed && review.reviewBasis?.trim());
    const externalEntries = program ? [...(program.externalEntries ?? []), ...(program.guestEntries ?? []), ...(program.collaborationEntries ?? [])] : [];
    const sourceEntryById = new Map(slot.entries.map((entry) => [uuid(`entry:${entry.id}`), entry]));
    const addedEntries = performance.entries.filter((entry) => !sourceEntryById.has(entry.id));
    if (program) {
      check(slot.entries.every((entry) => performance.entries.some((item) => item.id === uuid(`entry:${entry.id}`))), `Reviewed program lost source entries for ${key}.`);
      check(addedEntries.length === externalEntries.length && addedEntries.every((entry, index) => entry.rawTitle === (externalEntries[index].title) && (externalEntries[index].cover == null || entry.coverStatus === (externalEntries[index].cover ? 'cover' : 'unknown'))), `Reviewed guest program differs for ${key}.`);
      for (const [index, entry] of addedEntries.entries()) {
        const review = externalEntries[index];
        const singerNames = entry.memberIds.map((id) => catalog.members.find((member) => member.id === id)?.name);
        const artistNames = entry.artistIds.map((id) => catalog.artists.find((artist) => artist.id === id)?.name);
        if (review?.artist) check(digest(sorted(artistNames)) === digest([review.artist]), `Reviewed guest artist differs for ${key}:${entry.position}.`);
        if (review?.singers) check(digest(sorted([...singerNames, ...artistNames])) === digest(sorted(review.singers)), `Reviewed guest singers differ for ${key}:${entry.position}.`);
      }
    }
    check((performance.sourceSlots ?? []).some((binding) => binding.sourceId === uuid(post.source.id) && binding.slotIndex === index), `Missing exact source-slot binding for ${key}.`);
    check(performance.completeness === (completenessReviewed ? slotReview.completeness : 'unknown'), `Unreviewed completeness classification for ${key}.`);
    if (performance.completeness !== 'unknown') check((performance.evidence ?? []).some((e) => e.fieldPath === 'completeness' && citationValid(e, performance.sourceIds)), `Missing completeness citation for ${key}.`);
    check(performance.entries.length === slot.entries.length + externalEntries.length, `Entry count differs for ${key}.`);
    for (const field of ['format', 'organizerRole', 'access']) {
      if (event[field] && event[field] !== 'unknown') check(event.evidence.some((e) => e.fieldPath === field && citationValid(e, performance.sourceIds)), `Missing ${field} tag citation for ${key}.`);
    }
    for (const occasion of event.occasions) check(event.evidence.some((e) => e.fieldPath === `occasions.${occasion}` && citationValid(e, performance.sourceIds)), `Missing ${occasion} occasion citation for ${key}.`);
    for (const field of ['scheduledStart', 'scheduledEnd', 'durationMinutes', 'stageVenueName']) {
      if (performance[field] != null) check((performance.evidence ?? []).some((e) => e.fieldPath === field && citationValid(e, performance.sourceIds)), `Missing ${field} citation for ${key}.`);
    }
    for (const entry of performance.entries) {
      check((entry.tags ?? []).every((tag) => tag === 'debut') && new Set(entry.tags ?? []).size === (entry.tags ?? []).length, `Invalid song-entry tags for ${key}:${entry.position}.`);
      if (entry.tags?.includes('debut')) check(entry.kind === 'song' && DEBUT_SONG_TITLES.has(songs.get(entry.songId)?.title) && entry.evidence.some((evidence) => evidence.fieldPath === 'tags.debut' && /初披露|初お披露目|新曲[\s\S]*お披露目/.test(evidence.quote ?? '') && citationValid(evidence, performance.sourceIds)), `Missing first-performance citation for ${key}:${entry.position}.`);
      const manualEntry = program && addedEntries.includes(entry);
      check((entry.evidence.length > 0 || manualEntry) && entry.evidence.every((e) => citationValid(e, performance.sourceIds)), `Invalid generated entry citation for ${key}.`);
      check(entry.memberIds.every((id) => members.has(id)) && entry.artistIds.every((id) => artists.has(id)), `Unknown singer or artist for ${key}.`);
      const sourceEntry = program ? sourceEntryById.get(entry.id) : slot.entries.find((e) => e.position === entry.position);
      const expectedTitle = sourceEntry && !sourceEntry.originalArtist ? aliases.get(sourceEntry.rawTitle) ?? sourceEntry.rawTitle : sourceEntry?.rawTitle;
      if (entry.kind === 'song' && !manualEntry) check(songs.get(entry.songId)?.title === expectedTitle, `Canonical song or alias differs for ${key}:${entry.position}.`);
      if (entry.coverStatus === 'cover' && songs.get(entry.songId)?.originalArtist) check(entry.evidence.some((evidence) => evidence.fieldPath === 'originalArtist' && citationValid(evidence, performance.sourceIds)), `Missing original artist citation for ${key}:${entry.position}.`);
    }
    for (const evidence of [...(performance.evidence ?? []), ...event.evidence, ...performance.participation.flatMap((m) => m.evidence)]) check(citationValid(evidence, performance.sourceIds), `Invalid field citation for ${key}.`);
  }
  const songEntries = performance?.entries.filter((e) => e.kind === 'song') ?? slot.entries.filter((e) => e.kind === 'song');
  return {
    key, disposition: match ? 'matched' : unresolved?.disposition ?? 'requires_review', authorMemberId: post.source.authorMemberId, completenessReviewed,
    performanceId: performance?.id ?? null, eventernoteId: match?.eventernoteId ?? null, slotDigest: digest(slot.entries),
    entryCount: slot.entries.length, songCount: songEntries.length,
    versions: songEntries.reduce((out, e) => ({ ...out, [e.lengthVariant]: (out[e.lengthVariant] ?? 0) + 1 }), {}),
    singerIds: sorted(new Set(songEntries.flatMap((e) => e.memberIds))), guestCredits: songEntries.filter((e) => e.artistIds.length).length,
    covers: songEntries.filter((e) => e.coverStatus === 'cover').length,
    tags: event ? { format: event.format, organizerRole: event.organizerRole, access: event.access, occasions: event.occasions } : null,
    durationBasis: performance?.durationBasis ?? 'unknown', fieldCitations: performance?.evidence?.length ?? 0,
    contextPostIds: match?.contextPostIds ?? Object.values(contexts).filter((c) => c.relatedSetlistPostIds?.includes(post.postId)).map((c) => c.id),
    reviewReason: match?.matchBasis ?? unresolved?.reason ?? 'Exact event review required.', candidateEventernoteIds: match ? [] : unresolved?.candidateEventernoteIds ?? []
  };
});
const slotKeys = new Set(slots.map((s) => s.key));
for (const key of matches.keys()) check(slotKeys.has(key), `Reviewed source slot missing: ${key}.`);
const expectedIds = new Set(rows.filter((r) => r.performanceId).map((r) => r.performanceId));
const recapReviews = await readJson(path.join(root, 'data/performances/event-recap-reviews.json'), { reviews: [] });
const manualReferences = await readJson(path.join(root, 'data/performances/manual-cover-references.json'), { references: [] });
for (const review of recapReviews.reviews.filter((review) => !review.draftOnly)) {
  const id = uuid(`performance:${review.postId}:${review.slotIndex ?? 0}`);
  const performance = performances.get(id);
  const reference = manualReferences.references.find((item) => item.id === review.manualReferenceId);
  const event = events.get(performance?.eventId);
  const context = contexts[review.postId];
  check(review.reviewed === true && Boolean(review.matchBasis?.trim()) && authorValid(context, context?.memberId) && context.text.includes(review.eventQuote), `Invalid reviewed event recap ${review.postId}.`);
  check(Boolean(reference && reference.reviewStatus === 'identified' && reference.performanceBinding?.status === 'reviewed' && reference.performanceBinding.eventernoteId === review.eventernoteId && reference.tweetIngestionEligible === false && hash(await readFile(path.join(root, reference.assetPath))) === reference.assetSha256), `Invalid manual setlist reference ${review.postId}.`);
  check(Boolean(performance?.manualSetlist?.reviewed && performance.manualSetlist.assetSha256 === reference?.assetSha256 && performance.manualSetlist.referenceUrl === reference?.referenceUrl && event?.eventernoteUrl === `https://www.eventernote.com/events/${review.eventernoteId}`), `Missing manual provenance ${review.postId}.`);
  check(Boolean(performance && performance.entries.length === reference?.entries.length && performance.entries.every((entry, index) => { const original = reference.entries[index]; return entry.position === original.position && entry.rawTitle === original.title && digest(sorted(entry.memberIds)) === digest(sorted(original.memberIds)) && entry.coverStatus === original.coverStatus && entry.lengthVariant === (original.lengthVariant === 'unspecified' ? 'full' : original.lengthVariant); })), `Manual setlist transcription differs ${review.postId}.`);
  if (performance && event) for (const evidence of [...performance.evidence, ...event.evidence]) check(citationValid(evidence, performance.sourceIds), `Invalid recap field citation ${review.postId}.`);
  check(!expectedIds.has(id), `Duplicate manual performance ${review.postId}.`);
  expectedIds.add(id);
}
check(expectedIds.size === catalog.performances.length, 'Generated catalog has unreviewed or duplicate slot performances.');
if (live) {
  const published = new Map(live.performances.map((p) => [p.id, p]));
  check(published.size === expectedIds.size, 'Published performance count differs.');
  for (const performance of catalog.performances) {
    const current = published.get(performance.id);
    check(Boolean(current && current.status === 'published' && digest(semantic(current)) === digest(semantic(performance))), `Published content differs: ${performance.id}.`);
  }
  for (const kind of ['events', 'songs', 'sources', 'artists', 'members']) {
    const publishedRecords = new Map(live[kind].map((record) => [record.id, record]));
    check(digest(sorted([...publishedRecords.keys()])) === digest(sorted(catalog[kind].map((record) => record.id))), `Published ${kind} identities differ.`);
    const metadata = (record) => {
      const { version, ...fields } = record;
      if (kind === 'sources' && fields.postedAt) fields.postedAt = new Date(fields.postedAt).toISOString();
      if (fields.evidence) fields.evidence = evidenceKey(fields.evidence);
      for (const field of ['occasions', 'aliases', 'memberIds']) if (fields[field]) fields[field] = sorted(fields[field]);
      return fields;
    };
    for (const record of catalog[kind]) {
      const current = publishedRecords.get(record.id);
      check(Boolean(current && digest(metadata(current)) === digest(metadata(record))), `Published ${kind} content differs: ${record.id}.`);
    }
  }
} else warnings.push('Publication not compared: generated catalog only.');
const unverifiedAccounts = accountConfig.accounts.filter((a) => !accountByMember.has(a.memberId)).map((a) => ({ memberId: a.memberId, handle: a.handle, enabled: a.enabled ?? true }));
const unresolvedSlots = rows.filter((r) => r.disposition !== 'matched');
if (unresolvedSlots.length) warnings.push(`${unresolvedSlots.length} source slots still require exact event resolution.`);
const tagCoverage = Object.fromEntries(['format', 'organizerRole', 'access'].map((field) => {
  const values = catalog.events.reduce((counts, event) => ({ ...counts, [event[field]]: (counts[event[field]] ?? 0) + 1 }), {});
  const unresolvedEventIds = catalog.events.filter((event) => !event[field] || event[field] === 'unknown').map((event) => event.id);
  if (unresolvedEventIds.length) warnings.push(`${unresolvedEventIds.length} events lack source-backed ${field} classification.`);
  return [field, { values, classified: catalog.events.length - unresolvedEventIds.length, total: catalog.events.length, unresolvedEventIds }];
}));
const usage = options.offline ? { status: 'not_checked_offline' } : await usageSummary();
const report = {
  generatedAt: new Date().toISOString(), schemaVersion: 4,
  tagCoverage,
  validation: { status: errors.length ? 'needs_attention' : 'consistent', errors, warnings },
  publication: { status: live ? 'compared_supplied_published_snapshot' : 'generated_catalog_only', snapshot: publishedFile ? path.relative(root, publishedFile) : null, snapshotDigest: live ? digest(live) : null },
  counts: { manualSetlists: recapReviews.reviews.filter((review) => !review.draftOnly).length, draftOnlyManualSetlists: recapReviews.reviews.filter((review) => review.draftOnly).length, sourcePosts: extracted.length, extractedSlots: slots.length, reviewedMatches: reviewed.length, reviewedPosts: new Set(reviewed.map((m) => m.postId)).size, matchedSlots: rows.length - unresolvedSlots.length, unresolvedSlots: unresolvedSlots.length, publishedPerformances: live?.performances.length ?? null },
  generated: Object.fromEntries(['performances', 'events', 'songs', 'sources'].map((kind) => [kind, catalog[kind].length])),
  coverage: { historicalRosterEnumerationRequired: false, enabledVerifiedAuthors: enabledAccounts.map((a) => ({ memberId: a.memberId, userId: a.userId })), unverifiedAccounts, unresolvedFormerNames: accountConfig.unresolved ?? [], queries: coverage },
  provider: { ...usage, billingConfirmed: false },
  unresolvedSlots, slots: rows
};
await writeJson(path.join(privateDir, 'dataset-audit.json'), report);
console.log(JSON.stringify({ validation: report.validation, publication: report.publication.status, counts: report.counts, generated: report.generated, provider: report.provider }, null, 2));
if (errors.length) process.exitCode = 1;
