import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { MEMBERS } from '../../src/data/catalog.ts';
import { DEBUT_SONG_TITLES } from '../../src/features/performances/entryTags.ts';
import { applyPerformanceDefaults } from './version.mjs';
import { hash, privateDir, readJson, root, writeJson } from './state.mjs';

const uuid = (value) => {
  const h = hash(value);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const reviewed = await readJson(path.join(root, 'data/performances/reviewed-matches.json'), []);
const extracted = await readJson(path.join(privateDir, 'extracted.json'), []);
const discovered = await readJson(path.join(privateDir, 'discovery/events.json'), {});
const eventDetails = await readJson(path.join(privateDir, 'discovery/details.json'), {});
const historical = await readJson(path.join(root, 'data/performances/historical-members.json'), []);
const contextPosts = await readJson(path.join(privateDir, 'context-posts.json'), {});
const resolutions = await readJson(path.join(root, 'data/performances/song-resolutions.json'), { officialReleaseTracks: [], aliases: [] });
const costumeBackfill = await readJson(path.join(root, 'data/performances/costume-backfill.json'), { version: 1, costumes: [], sources: [], performances: [] });
const officialDocuments = await readJson(path.join(root, 'data/performances/official-documents.json'), {});
const setlistReviews = await readJson(path.join(root, 'data/performances/setlist-reviews.json'), { posts: {} });
const imageTranscriptions = await readJson(path.join(root, 'data/performances/image-transcriptions.json'), {});
const entryTagReviews = await readJson(path.join(root, 'data/performances/entry-tag-reviews.json'), { reviews: [] });
for (const review of entryTagReviews.reviews) {
  const context = contextPosts[review.evidence?.postId];
  if (review.reviewed !== true || !review.reviewBasis?.trim() || review.tag !== 'debut' || !DEBUT_SONG_TITLES.has(review.songTitle) || !context?.text.includes(review.evidence?.quote) || !review.evidence.quote.includes(review.songTitle) || !/初披露|初お披露目|新曲[\s\S]*お披露目/.test(review.evidence.quote)) throw new Error(`Invalid reviewed entry tag for ${review.postId}.`);
  const entries = extracted.find((post) => post.postId === review.postId)?.slots[review.slotIndex]?.entries;
  if (entries?.filter((entry) => entry.kind === 'song' && entry.rawTitle === review.songTitle && entry.position === review.position).length !== 1) throw new Error(`Entry tag requires one exact song in ${review.postId}.`);
}
const manualReferences = await readJson(path.join(root, 'data/performances/manual-cover-references.json'), { references: [] });
const recapReviews = await readJson(path.join(root, 'data/performances/event-recap-reviews.json'), { reviews: [] });
const manualPosts = new Map();
for (const review of recapReviews.reviews) {
  const reference = manualReferences.references.find((item) => item.id === review.manualReferenceId);
  const context = contextPosts[review.postId];
  if (!context?.text.includes(review.eventQuote) || !review.reviewed || !review.matchBasis?.trim() || !context || reference?.reviewStatus !== 'identified' || reference.performanceBinding?.status !== 'reviewed' || reference.performanceBinding.eventernoteId !== review.eventernoteId || reference.performanceBinding.performanceId !== (review.performanceId ?? uuid(`performance:${review.postId}:${review.slotIndex ?? 0}`)) || !reference.reviewBasis?.trim() || !reference.performanceBinding.reviewBasis?.trim() || reference.tweetIngestionEligible !== false || !reference.assetPath?.startsWith('data/performances/manual-evidence/') || reference.assetPath.includes('..') || hash(await readFile(path.join(root, reference.assetPath))) !== reference.assetSha256) throw new Error('Manual setlist requires a reviewed event binding and unchanged repository-owned image.');
  if (!reference.entries.length || reference.entries.some((entry, index) => entry.position !== index + 1 || entry.identificationStatus !== 'reviewed' || !entry.title?.trim() || !Array.isArray(entry.memberIds))) throw new Error('Manual setlist contains unresolved or unordered entries.');
  const manualSetlist = { reviewed: true, referenceUrl: reference.referenceUrl, assetPath: reference.assetPath, assetSha256: reference.assetSha256, reviewBasis: `${reference.reviewBasis} ${reference.performanceBinding.reviewBasis}` };
  manualPosts.set(review.postId, { postId: review.postId, manualSetlist, source: { id: `tweet-${review.postId}`, kind: 'tweet', url: context.url, title: `@${context.handle}`, authorMemberId: context.memberId, postedAt: context.postedAt, excerpt: context.text, mediaUrls: context.mediaUrls }, slots: [{ label: review.slotLabel, entries: reference.entries.map((entry) => ({ id: `${reference.id}:${entry.position}`, position: entry.position, rawTitle: entry.title, kind: 'song', lengthVariant: entry.lengthVariant, coverStatus: entry.coverStatus, ...(entry.coverStatus === 'cover' ? { originalArtist: entry.originalArtist } : {}), memberIds: entry.memberIds, artistIds: [], arrangement: '', section: 'main', evidence: [] })) }] });
}
const manualEntryReviews = await readJson(path.join(root, 'data/performances/manual-entry-reviews.json'), { reviews: [] });
for (const review of manualEntryReviews.reviews) {
  if (review.reviewed !== true || !review.reviewBasis?.trim() || !review.assetPath?.startsWith('data/performances/manual-evidence/') || review.assetPath.includes('..')) throw new Error('Manual entry reviews need a reviewed basis and repository-owned evidence asset.');
  if (hash(await readFile(path.join(root, review.assetPath))) !== review.assetSha256) throw new Error(`Manual entry evidence asset changed for ${review.postId}.`);
  const entries = extracted.find((post) => post.postId === review.postId)?.slots[review.slotIndex]?.entries;
  const positions = new Set();
  for (const entry of review.entries) {
    if (positions.has(entry.position) || !entries?.some((candidate) => candidate.position === entry.position && candidate.rawTitle === entry.rawTitle)) throw new Error(`Manual entry review references a missing or duplicate entry for ${review.postId}.`);
    if (!['full', 'half', 'one_chorus', 'short', 'other', 'unspecified'].includes(entry.lengthVariant) || !entry.arrangement?.trim() || !entry.transcription?.trim() || !Number.isInteger(entry.plannedDurationSeconds) || entry.plannedDurationSeconds <= 0) throw new Error(`Invalid manual entry version for ${review.postId}:${entry.position}.`);
    positions.add(entry.position);
  }
}
const releaseTitles = new Set(resolutions.officialReleaseTracks.map((song) => song.title));
const releaseTracks = new Map();
for (const track of resolutions.officialReleaseTracks.filter((song) => song.releasedOn)) {
  const existing = releaseTracks.get(track.title);
  if (existing && existing.releasedOn !== track.releasedOn) throw new Error(`Conflicting official release dates for ${track.title}.`);
  releaseTracks.set(track.title, {
    ...track,
    releaseEvidence: [...(existing?.releaseEvidence ?? []), ...(track.releaseEvidence ?? [])]
  });
}
const songAliases = new Map(resolutions.aliases.map((alias) => [alias.rawTitle, alias.canonicalTitle]));
for (const alias of resolutions.aliases) {
  const evidence = alias.evidence.find((item) => item.postId);
  const source = evidence && extracted.find((item) => item.postId === evidence.postId)?.source;
  if (!releaseTitles.has(alias.canonicalTitle) || !source?.excerpt?.includes(evidence.quote)) throw new Error(`Song alias ${alias.rawTitle} needs exact member-post evidence and an official canonical title.`);
}
const catalog = { version: 1, members: [...MEMBERS, ...historical.map(({ evidence, ...member }) => member)], songs: [], artists: [], events: [], performances: [], sources: [], updatedAt: new Date().toISOString() };
if (costumeBackfill.version !== 1) throw new Error('Costume backfill has an unsupported version.');
catalog.costumes = costumeBackfill.costumes;
const songs = new Map();
const artists = new Map();
const sources = new Map();
const occasionPatterns = {
  anniversary: /周年|anniversary/i,
  birthday: /誕生日|生誕|birthday/i,
  regular: /定期/i,
  'release event': /リリース|発売記念/i,
  seasonal: /ハロウィン|Halloween|クリスマス|Christmas|大晦日|エイプリルフール/i
};
function reviewedEvidence(value, fieldPath, metadata, eventSourceId) {
  if (!value?.sourceUrl || !value.quote) throw new Error(`Missing reviewed evidence for ${metadata.id}.${fieldPath}.`);
  const source = [...sources.values()].find((item) => item.url === value.sourceUrl);
  const text = source?.id === eventSourceId ? `${metadata.title}\n${metadata.description ?? ''}` : source?.excerpt;
  if (!source || !text?.includes(value.quote)) throw new Error(`Evidence quote does not match source for ${metadata.id}.${fieldPath}.`);
  return { sourceId: source.id, fieldPath, quote: value.quote };
}
function releaseMetadata(title) {
  const track = releaseTracks.get(title);
  if (!track) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(track.releasedOn)) throw new Error(`Invalid release date for ${title}.`);
  const [year, month, day] = track.releasedOn.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) throw new Error(`Invalid release date for ${title}.`);
  const releaseEvidence = (track.releaseEvidence ?? []).map((evidence) => {
    const document = officialDocuments[evidence.sourceUrl];
    if (typeof evidence.quote !== 'string' || !evidence.quote.trim() || !document || document.reviewed !== true || !document.excerpt?.includes(evidence.quote)) throw new Error(`Release date evidence does not match a reviewed official source for ${title}.`);
    const sourceId = uuid(`official:${evidence.sourceUrl}${document.excerpt ? `:${hash(document.excerpt)}` : ''}`);
    if (!sources.has(sourceId)) sources.set(sourceId, { id: sourceId, kind: 'official', title: document.title, url: evidence.sourceUrl, excerpt: document.excerpt, mediaUrls: [] });
    return { sourceId, fieldPath: 'releasedOn', quote: evidence.quote };
  });
  if (!releaseEvidence.length) throw new Error(`Release date for ${title} needs exact official evidence.`);
  return { releasedOn: track.releasedOn, releaseEvidence };
}
function ensureArtist(name, kind) {
  if (!name?.trim() || !['group', 'unit', 'solo', 'guest'].includes(kind)) throw new Error('Entry artist credit needs a name and valid kind.');
  const normalizedName = name.trim().toLowerCase();
  const id = uuid(`artist:${normalizedName}`);
  const artist = { id, name: name.trim(), kind, memberIds: [] };
  const existing = artists.get(id);
  if (existing && (existing.name !== artist.name || existing.kind !== artist.kind)) throw new Error(`Conflicting entry artist credit for ${name}.`);
  artists.set(id, artist);
  return id;
}
for (const match of [...reviewed, ...recapReviews.reviews.filter((review) => review.draftOnly !== true)]) {
  if (match.reviewed !== true || !match.matchBasis) throw new Error('Every match needs an explicit reviewed evidence basis.');
  const post = extracted.find((item) => item.postId === match.postId) ?? manualPosts.get(match.postId);
  const listing = discovered[match.eventernoteId];
  const detail = eventDetails[match.eventernoteId];
  if (detail && (detail.fetchError || detail.refreshError || detail.title !== listing?.title || detail.date !== listing?.date)) throw new Error(`Event detail identity needs review for ${match.eventernoteId}.`);
  const metadata = listing && { ...listing, description: detail?.description ?? '' };
  if (!post || !metadata || !post.slots[match.slotIndex ?? 0]) throw new Error('Reviewed match references missing input.');
  if (match.officialUrl && ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(new URL(match.officialUrl).hostname)) throw new Error('Social posts must use verified member tweet evidence, not official document links.');
  const reviewedQuotes = [...new Set([match.organizerRoleEvidence, match.formatEvidence, match.accessEvidence, match.durationEvidence, match.stageVenueEvidence, match.scheduledStartEvidence, match.scheduledEndEvidence, match.eventStartsAtEvidence, match.eventDoorsAtEvidence, ...(match.occasionEvidence ?? [])].filter((evidence) => evidence?.sourceUrl === metadata.detailUrl && !metadata.title.includes(evidence.quote)).map((evidence) => evidence.quote))].sort();
  const eventSourceId = uuid(`eventernote-source:${metadata.id}${reviewedQuotes.length ? `:${hash(JSON.stringify(reviewedQuotes))}` : ''}`);
  const tweetSourceId = uuid(post.source.id);
  sources.set(tweetSourceId, { ...post.source, id: tweetSourceId });
  const matchingEntryTags = entryTagReviews.reviews.filter((review) => review.postId === match.postId && review.slotIndex === (match.slotIndex ?? 0));
  const contextSourceIds = [...new Set([...(match.contextPostIds ?? []), ...matchingEntryTags.map((review) => review.evidence.postId)])].map((postId) => {
    const context = contextPosts[postId];
    if (!context) throw new Error(`Missing reviewed member context post ${postId}.`);
    const id = uuid(`tweet-${postId}`);
    sources.set(id, { id, kind: 'tweet', url: context.url, title: `@${context.handle}`, authorMemberId: context.memberId, postedAt: context.postedAt, excerpt: context.text, mediaUrls: context.mediaUrls });
    return id;
  });
  const matchingArtistCredits = Object.entries(resolutions.entryArtistCredits ?? {}).flatMap(([songTitle, credits]) => credits.filter((credit) => credit.postId === match.postId).map((credit) => ({ songTitle, ...credit })));
  for (const credit of matchingArtistCredits) {
    if (!post.slots[match.slotIndex ?? 0].entries.some((entry) => entry.rawTitle === credit.songTitle)) throw new Error(`Entry artist credit for missing exact title ${credit.songTitle} in post ${match.postId}.`);
  }
  sources.set(eventSourceId, { id: eventSourceId, kind: 'eventernote', title: metadata.title, url: metadata.detailUrl, excerpt: JSON.stringify({ date: metadata.date, venue: metadata.venue, doors: metadata.doorsTime, start: metadata.startTime, listingEnd: metadata.endTime, ...(reviewedQuotes.length ? { reviewedQuotes } : {}) }), mediaUrls: [] });
  const officialSourceIds = [...new Set([match.officialUrl, ...(match.officialSourceUrls ?? [])].filter(Boolean))].map((url) => {
    if (['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(new URL(url).hostname)) throw new Error('Official documents cannot bypass verified member tweet evidence.');
    const document = officialDocuments[url];
    const id = uuid(`official:${url}${document?.excerpt ? `:${hash(document.excerpt)}` : ''}`);
    if (document && document.reviewed !== true) throw new Error(`Official transcription requires review: ${url}`);
    sources.set(id, { id, kind: 'official', title: document?.title ?? metadata.title, url, ...(document?.excerpt ? { excerpt: document.excerpt } : {}), mediaUrls: [] });
    return id;
  });
  const evidenceSourceIds = new Set([tweetSourceId, eventSourceId, ...contextSourceIds, ...officialSourceIds]);
  const organizerRoles = new Set(['host', 'cohost', 'guest', 'unknown']);
  const organizerRole = match.organizerRole ?? 'unknown';
  const organizerRoleEvidence = match.organizerRoleEvidence;
  if (!organizerRoles.has(organizerRole)) throw new Error(`Invalid organizer role for event ${metadata.id}.`);
  if (organizerRole === 'unknown' ? organizerRoleEvidence !== undefined : !organizerRoleEvidence?.sourceUrl || !organizerRoleEvidence.quote) {
    throw new Error(`Organizer role needs exact reviewed source evidence for event ${metadata.id}.`);
  }
  const eventEvidence = [{ sourceId: eventSourceId, quote: metadata.title }];
  if (organizerRoleEvidence) eventEvidence.push(reviewedEvidence(organizerRoleEvidence, 'organizerRole', metadata, eventSourceId));
  if (!['oneman', 'twoman', 'taiban', 'festival', 'other', 'unknown'].includes(match.format ?? 'unknown')) throw new Error(`Invalid event format for event ${metadata.id}.`);
  if (match.format && match.format !== 'unknown') eventEvidence.push(reviewedEvidence(match.formatEvidence ?? { sourceUrl: metadata.detailUrl, quote: metadata.title }, 'format', metadata, eventSourceId));
  const access = match.access ?? 'unknown';
  if (!['in_person', 'stream', 'hybrid', 'unknown'].includes(access)) throw new Error(`Invalid access for event ${metadata.id}.`);
  if (access !== 'unknown') eventEvidence.push(reviewedEvidence(match.accessEvidence, 'access', metadata, eventSourceId));
  for (const occasion of match.occasions ?? []) {
    const evidence = match.occasionEvidence?.find((item) => item.value === occasion);
    if (!evidence && !occasionPatterns[occasion]?.test(metadata.title)) throw new Error(`Occasion ${occasion} needs supporting title or explicit evidence for event ${metadata.id}.`);
    eventEvidence.push(reviewedEvidence(evidence ?? { sourceUrl: metadata.detailUrl, quote: metadata.title }, `occasions.${occasion}`, metadata, eventSourceId));
  }
  const performanceEvidence = post.manualSetlist ? [{ sourceId: tweetSourceId, fieldPath: 'eventId', quote: match.eventQuote }] : [];
  const sourceSlot = post.slots[match.slotIndex ?? 0];
  const sourceReview = setlistReviews.posts[match.postId];
  const slotReview = sourceReview?.slots.find((slot) => slot.slotIndex === (match.slotIndex ?? 0));
  let completeness = 'unknown';
  if (slotReview) {
    const entryHash = hash(JSON.stringify(sourceSlot.entries.map((entry) => [entry.position, entry.rawTitle, entry.kind])));
    if (!sourceReview.reviewed || sourceReview.sourceTextHash !== hash(post.source.excerpt) || slotReview.entryHash !== entryHash) throw new Error(`Setlist completeness review is stale for ${match.postId}:${match.slotIndex ?? 0}.`);
    if (!['complete', 'partial', 'unknown'].includes(slotReview.completeness)) throw new Error(`Invalid completeness review for ${match.postId}.`);
    if (sourceReview.medium === 'image') {
      const bytes = await readFile(path.join(privateDir, 'media', `${match.postId}-0.jpg`));
      if (hash(bytes) !== sourceReview.imageHash || hash(JSON.stringify(imageTranscriptions[match.postId]?.lines)) !== sourceReview.transcriptionHash) throw new Error(`Reviewed setlist image changed for ${match.postId}.`);
    } else if (sourceReview.medium !== 'text') throw new Error(`Invalid completeness review medium for ${match.postId}.`);
    completeness = slotReview.completeness;
    if (completeness !== 'unknown') performanceEvidence.push({ sourceId: tweetSourceId, fieldPath: 'completeness', quote: sourceReview.medium === 'image' ? sourceSlot.entries[0].evidence[0].quote : post.source.excerpt, ...(sourceReview.medium === 'image' ? { mediaIndex: 0 } : {}) });
  }
  if (match.durationMinutes != null) {
    if (!Number.isFinite(match.durationMinutes) || match.durationMinutes <= 0 || !['scheduled', 'actual'].includes(match.durationBasis)) throw new Error(`Invalid stage duration for event ${metadata.id}.`);
    performanceEvidence.push(reviewedEvidence(match.durationEvidence, 'durationMinutes', metadata, eventSourceId));
  }
  if (match.stageVenueName) performanceEvidence.push(reviewedEvidence(match.stageVenueEvidence, 'stageVenueName', metadata, eventSourceId));
  for (const field of ['scheduledStart', 'scheduledEnd']) {
    if (match[field]) {
      if (!Number.isFinite(Date.parse(match[field]))) throw new Error(`Invalid reviewed stage time for ${metadata.id}.${field}.`);
      performanceEvidence.push(reviewedEvidence(match[`${field}Evidence`], field, metadata, eventSourceId));
    }
  }
  for (const [field, eventField] of [['eventStartsAt', 'startsAt'], ['eventDoorsAt', 'doorsAt']]) {
    if (match[field]) {
      if (!Number.isFinite(Date.parse(match[field]))) throw new Error(`Invalid reviewed event time for ${metadata.id}.${field}.`);
      eventEvidence.push(reviewedEvidence(match[`${field}Evidence`], eventField, metadata, eventSourceId));
    }
  }
  const event = {
    id: uuid(`event:${metadata.id}`), title: metadata.title, date: metadata.date, venueName: metadata.venue, region: '',
    doorsAt: match.eventDoorsAt ?? (metadata.doorsTime ? `${metadata.date}T${metadata.doorsTime}:00+09:00` : undefined),
    startsAt: match.eventStartsAt ?? (metadata.startTime ? `${metadata.date}T${metadata.startTime}:00+09:00` : undefined),
    eventernoteUrl: metadata.detailUrl, officialUrl: match.officialUrl, format: match.format ?? 'unknown', organizerRole, occasions: match.occasions ?? [], access, status: 'completed', version: 1,
    evidence: eventEvidence
  };
  if (!catalog.events.some((item) => item.id === event.id)) catalog.events.push(event);
  const releaseSourceIds = new Set();
  const entries = post.slots[match.slotIndex ?? 0].entries.map((entry) => {
    const artistResolutions = (resolutions.externalCovers ?? []).filter((cover) => cover.title === entry.rawTitle && cover.evidence?.postId === match.postId && cover.originalArtistEvidence?.length);
    if (artistResolutions.length > 1) throw new Error(`Conflicting original artist resolutions for ${match.postId}:${entry.rawTitle}.`);
    const artistResolution = artistResolutions[0];
    if (artistResolution && (!artistResolution.originalArtist?.trim() || entry.coverStatus !== 'cover' || (entry.originalArtist && entry.originalArtist !== artistResolution.originalArtist))) throw new Error(`Invalid original artist resolution for ${match.postId}:${entry.rawTitle}.`);
    const originalArtist = entry.originalArtist || artistResolution?.originalArtist;
    const originalArtistEvidence = (artistResolution?.originalArtistEvidence ?? []).map((evidence) => {
      const reviewed = reviewedEvidence(evidence, 'originalArtist', metadata, eventSourceId);
      if (!evidenceSourceIds.has(reviewed.sourceId)) throw new Error(`Original artist evidence is not included in performance sources for ${metadata.id}.`);
      return reviewed;
    });
    const canonicalTitle = !entry.originalArtist ? songAliases.get(entry.rawTitle) ?? entry.rawTitle : entry.rawTitle;
    const songKey = `${canonicalTitle}:${entry.originalArtist ?? ''}`;
    const songId = entry.kind === 'song' ? uuid(`song:${songKey}`) : null;
    const release = songId ? releaseMetadata(canonicalTitle) : null;
    for (const evidence of release?.releaseEvidence ?? []) releaseSourceIds.add(evidence.sourceId);
    if (songId && !songs.has(songId)) songs.set(songId, { id: songId, title: canonicalTitle, reading: '', aliases: [], originalArtist, repertoire: entry.coverStatus === 'cover' ? 'external' : releaseTitles.has(canonicalTitle) && !entry.originalArtist ? 'original' : 'unknown', ...(release ?? {}) });
    if (songId && release) {
      const song = songs.get(songId);
      if (song.releasedOn && song.releasedOn !== release.releasedOn) throw new Error(`Conflicting release dates for ${canonicalTitle}.`);
      song.releasedOn = release.releasedOn;
      song.releaseEvidence = [...new Map([...(song.releaseEvidence ?? []), ...release.releaseEvidence].map((evidence) => [JSON.stringify(evidence), evidence])).values()];
    }
    if (songId && originalArtist) {
      const song = songs.get(songId);
      if (song.originalArtist && song.originalArtist !== originalArtist) throw new Error(`Conflicting original artists for ${canonicalTitle}.`);
      song.originalArtist = originalArtist;
    }
    if (songId && canonicalTitle !== entry.rawTitle) songs.get(songId).aliases = [...new Set([...songs.get(songId).aliases, entry.rawTitle])];
    const { originalArtist: _, ...value } = applyPerformanceDefaults(entry, resolutions.performanceDefaults);
    const memberEvidence = Object.entries(match.memberContext ?? {}).filter(([memberId]) => entry.memberIds.includes(memberId)).map(([, context]) => ({ sourceId: uuid(`tweet-${context.postId}`), fieldPath: 'memberIds', quote: context.quote }));
    const memberScopes = Object.fromEntries(Object.entries(match.memberContext ?? {}).filter(([memberId, context]) => entry.memberIds.includes(memberId) && context.songScopes?.[entry.rawTitle]).map(([memberId, context]) => [memberId, context.songScopes[entry.rawTitle]]));
    const entryArtistIds = [];
    const artistEvidence = [];
    for (const credit of matchingArtistCredits.filter((item) => item.songTitle === entry.rawTitle)) {
      for (const artist of credit.artists ?? []) {
        entryArtistIds.push(ensureArtist(artist.name, artist.kind));
        if (!artist.evidence?.length) throw new Error(`Entry artist credit for ${artist.name} needs source evidence.`);
        for (const evidence of artist.evidence) {
          const reviewed = reviewedEvidence(evidence, 'artistIds', metadata, eventSourceId);
          if (!evidenceSourceIds.has(reviewed.sourceId)) throw new Error(`Entry artist evidence is not included in performance sources for ${metadata.id}.`);
          artistEvidence.push(reviewed);
        }
      }
    }
    const manualReviews = manualEntryReviews.reviews.filter((review) => review.postId === match.postId && review.slotIndex === (match.slotIndex ?? 0)).flatMap((review) => review.entries.filter((candidate) => candidate.position === entry.position && candidate.rawTitle === entry.rawTitle));
    if (manualReviews.length > 1) throw new Error(`Conflicting manual entry reviews for ${match.postId}:${entry.position}.`);
    const manualVersion = manualReviews[0];
    const tags = matchingEntryTags.filter((review) => review.songTitle === entry.rawTitle && review.position === entry.position);
    return { ...value, ...(manualVersion ? { lengthVariant: manualVersion.lengthVariant, arrangement: manualVersion.arrangement } : {}), id: uuid(`entry:${entry.id}`), songId, tags: tags.map((review) => review.tag), memberScopes, artistIds: [...new Set([...value.artistIds, ...entryArtistIds])], medleyGroup: entry.medleyGroup ?? '', evidence: [...entry.evidence.map((evidence) => ({ ...evidence, sourceId: tweetSourceId })), ...memberEvidence, ...artistEvidence, ...originalArtistEvidence, ...tags.map((review) => ({ sourceId: uuid(`tweet-${review.evidence.postId}`), fieldPath: `tags.${review.tag}`, quote: review.evidence.quote }))] };
  });
  const performance = {
    id: uuid(`performance:${match.postId}:${match.slotIndex ?? 0}`), eventId: event.id, label: match.slotLabel ?? post.slots[match.slotIndex ?? 0].label,
    ...(match.scheduledStart ? { scheduledStart: match.scheduledStart } : {}), ...(match.scheduledEnd ? { scheduledEnd: match.scheduledEnd } : {}), ...(match.stageVenueName ? { stageVenueName: match.stageVenueName } : {}), ...(match.durationMinutes != null ? { durationMinutes: match.durationMinutes } : {}), durationBasis: match.durationBasis ?? 'unknown', completeness, status: 'published', revisionId: uuid(`revision:${match.postId}:1`), revisionNumber: 1,
    entries, ...(post.manualSetlist ? { manualSetlist: post.manualSetlist } : {}), sourceSlots: post.manualSetlist ? [] : [{ sourceId: tweetSourceId, slotIndex: match.slotIndex ?? 0 }], evidence: performanceEvidence, participation: [
      ...Object.entries(match.memberContext ?? {}).map(([memberId, context]) => ({ memberId, announcedStatus: 'unknown', actualStatus: 'partial', reason: 'guest', scope: context.scope, evidence: [{ sourceId: uuid(`tweet-${context.postId}`), quote: context.quote }] })),
      ...(match.participation ?? []).map(({ sourcePostId, sourceUrl, quote, announcedEvidence, manualReviewed, manualBasis, ...participation }) => {
        if (manualReviewed === true) {
          const entry = entries.find((item) => `song:${item.rawTitle}` === participation.scope);
          if (sourcePostId || sourceUrl || quote || announcedEvidence || !manualBasis?.trim() || (!entry && participation.scope !== 'event') || participation.actualStatus !== 'absent' || participation.announcedStatus !== 'unknown') throw new Error(`Invalid owner-reviewed song absence for ${metadata.id}.`);
          return { ...participation, scope: entry ? `entry:${entry.id}` : 'event', reason: `Owner-reviewed correction: ${manualBasis.trim()}`, evidence: [] };
        }
        if (Boolean(sourcePostId) === Boolean(sourceUrl)) throw new Error(`Participation needs one primary source for ${metadata.id}.`);
        const evidence = [sourceUrl ? reviewedEvidence({ sourceUrl, quote }, 'announcedStatus', metadata, eventSourceId) : { sourceId: uuid(`tweet-${sourcePostId}`), quote }];
        if (announcedEvidence) evidence.push(reviewedEvidence(announcedEvidence, 'announcedStatus', metadata, eventSourceId));
        if (evidence.some((item) => !evidenceSourceIds.has(item.sourceId))) throw new Error(`Participation source is not included for ${metadata.id}.`);
        return { ...participation, evidence };
      })
    ], sourceIds: [...new Set([tweetSourceId, eventSourceId, ...officialSourceIds, ...contextSourceIds, ...releaseSourceIds])], notes: '', updatedAt: catalog.updatedAt
  };
  const existing = catalog.performances.find(candidate => candidate.eventId === performance.eventId && candidate.label === performance.label);
  if (existing) {
    const signature = record => JSON.stringify(record.entries.map(entry => [entry.kind, entry.rawTitle, entry.lengthVariant, entry.arrangement, entry.section]));
    if (signature(existing) !== signature(performance)) throw new Error(`Conflicting setlists for event ${metadata.id}, slot ${performance.label || '(single slot)'}. Reconcile the sources before publication.`);
    existing.sourceIds = [...new Set([...existing.sourceIds, ...performance.sourceIds])];
    existing.sourceSlots = [...existing.sourceSlots, ...performance.sourceSlots];
    for (const [index, entry] of existing.entries.entries()) {
      entry.evidence = [...new Map([...entry.evidence, ...performance.entries[index].evidence].map(evidence => [JSON.stringify(evidence), evidence])).values()];
      entry.memberIds = [...new Set([...entry.memberIds, ...performance.entries[index].memberIds])];
      entry.memberScopes = { ...entry.memberScopes, ...performance.entries[index].memberScopes };
      entry.artistIds = [...new Set([...entry.artistIds, ...performance.entries[index].artistIds])];
    }
    for (const participant of performance.participation) {
      const prior = existing.participation.find(item => item.memberId === participant.memberId);
      if (prior && prior.actualStatus !== participant.actualStatus) throw new Error(`Conflicting participation for ${participant.memberId} in event ${metadata.id}.`);
      if (!prior) existing.participation.push(participant);
    }
  } else catalog.performances.push(performance);
}
catalog.songs = [...songs.values()];
catalog.artists = [...artists.values()].sort((a, b) => a.name.localeCompare(b.name, 'ja') || a.id.localeCompare(b.id));
for (const source of costumeBackfill.sources) {
  const existing = sources.get(source.id);
  if (existing && (existing.url !== source.url || existing.kind !== source.kind || JSON.stringify(existing.mediaUrls ?? []) !== JSON.stringify(source.mediaUrls ?? []))) throw new Error(`Conflicting costume source ${source.id}.`);
  if (!existing) sources.set(source.id, source);
}
const performanceById = new Map(catalog.performances.map((performance) => [performance.id, performance]));
for (const backfill of costumeBackfill.performances) {
  const performance = performanceById.get(backfill.id);
  if (!performance || performance.eventId !== backfill.eventId) throw new Error(`Costume backfill references an unmatched performance ${backfill.id}.`);
  if (performance.costumes !== undefined && JSON.stringify(performance.costumes) !== JSON.stringify(backfill.costumes)) throw new Error(`Conflicting costume assignments for ${backfill.id}.`);
  performance.costumes = backfill.costumes;
  performance.evidence = [...new Map([...performance.evidence, ...backfill.evidence].map((evidence) => [JSON.stringify(evidence), evidence])).values()];
  performance.sourceIds = [...new Set([...performance.sourceIds, ...backfill.sourceIds])];
}
catalog.sources = [...sources.values()];
await writeJson(path.join(root, 'public/performances/catalog.json'), catalog);
console.log(JSON.stringify({ performances: catalog.performances.length, events: catalog.events.length, songs: catalog.songs.length, sources: catalog.sources.length }));
