import { createHash } from 'node:crypto';
import { parseTitleAnnotations } from './version.mjs';

export const uuid = (value) => {
  const h = createHash('sha256').update(value).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

export function nextSetlistCheck(event) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.date ?? '')) throw new Error('Invalid event date');
  const start = event.startTime ?? '';
  const end = event.endTime ?? '';
  if ((!end && /^2[23]:/.test(start)) || (!start && /^0[0-6]:/.test(end))) return null;
  const overnight = start && end && end <= start;
  const days = overnight && end > '07:00' ? 2 : 1;
  return new Date(Date.parse(`${event.date}T07:00:00+09:00`) + days * 86400000).toISOString();
}

export function verifiedPost(tweet, accounts) {
  const account = accounts.accounts.find(
    (a) => a.enabled !== false && String(a.userId) === String(tweet.author?.id)
  );
  if (
    !account ||
    tweet.retweeted_tweet ||
    tweet.isRetweet ||
    !/^\d+$/.test(String(tweet.id)) ||
    !tweet.text ||
    !Number.isFinite(Date.parse(tweet.createdAt))
  )
    return null;
  const media =
    tweet.extendedEntities?.media ?? tweet.extended_entities?.media ?? tweet.media?.photos ?? [];
  return {
    id: String(tweet.id),
    memberId: account.memberId,
    authorId: String(account.userId),
    handle: account.handle,
    text: tweet.text,
    postedAt: new Date(tweet.createdAt).toISOString(),
    url: `https://x.com/${account.handle}/status/${tweet.id}`,
    mediaUrls: media
      .filter((m) => !m.type || m.type === 'photo')
      .map((m) => m.media_url_https ?? m.media_url ?? m.url)
      .filter((u) => /^https:\/\/pbs\.twimg\.com\//.test(u ?? '')),
    inReplyToId: tweet.inReplyToId || null,
    quotedPostId: tweet.quoted_tweet?.id ?? null,
    fetchedAt: new Date().toISOString()
  };
}

export function parseAutomaticSetlist(post, catalog) {
  const songs = new Map();
  for (const song of catalog.songs.filter((s) => s.repertoire === 'original')) {
    for (const title of [song.title, ...(song.aliases ?? [])])
      songs.set(title.normalize('NFKC').toLocaleLowerCase(), song);
  }
  const entries = [];
  const unresolved = [];
  const lines = post.text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#') && !/^https?:/.test(s));
  for (const line of lines) {
    if (/^[①-⑳]$/u.test(line)) continue;
    const parsed = parseTitleAnnotations(line);
    const title = parsed.title.replace(/^(?:[①-⑳]|\d+[.．、]\s*)/u, '').trim();
    const song = songs.get(title.normalize('NFKC').toLocaleLowerCase());
    const kind = /^(?:MC|SMC|shortMC)$/i.test(title) ? 'mc' : 'song';
    if (!song && kind === 'song') unresolved.push(line);
    entries.push({
      id: uuid(`entry:${post.id}:${entries.length}`),
      position: entries.length + 1,
      kind,
      songId: song?.id ?? null,
      rawTitle: title,
      lengthVariant: parsed.lengthVariant === 'unspecified' ? 'full' : parsed.lengthVariant,
      arrangement: parsed.arrangement,
      coverStatus: song ? 'original' : 'unknown',
      section: 'main',
      memberIds: [],
      artistIds: [],
      medleyGroup: '',
      evidence: [{ sourceId: `tweet-${post.id}`, quote: line }],
      tags: []
    });
  }
  if (!entries.length) unresolved.push('No text setlist; image transcription required.');
  if (post.mediaUrls.length) unresolved.push('Attached image requires manual review.');
  return {
    postId: post.id,
    source: {
      id: `tweet-${post.id}`,
      kind: 'tweet',
      url: post.url,
      title: `Setlist by @${post.handle}`,
      authorMemberId: post.memberId,
      postedAt: post.postedAt,
      excerpt: post.text,
      mediaUrls: post.mediaUrls
    },
    slots: entries.length ? [{ label: '', entries }] : [],
    unresolved,
    reviewStatus: 'requires_event_match',
    textReviewed: true,
    imageReviewed: false
  };
}

const normalize = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

export function matchAutomaticEvent(post, parent, events) {
  if (!parent || parent.authorId !== post.authorId) return null;
  const local = new Date(Date.parse(post.postedAt) + 9 * 3600000);
  const dates = [local.toISOString().slice(0, 10)];
  if (local.getUTCHours() < 6)
    dates.push(new Date(local.getTime() - 86400000).toISOString().slice(0, 10));
  const text = normalize(parent.text);
  const candidates = events.filter((event) => {
    if (!dates.includes(event.date)) return false;
    const title = normalize(event.title);
    const venues = [
      event.venue,
      ...(String(event.venue ?? '').match(/[A-Z][A-Za-z0-9 .+_-]+/g) ?? [])
    ].map(normalize);
    return (
      title.length >= 6 &&
      text.includes(title) &&
      venues.some((venue) => venue.length >= 4 && text.includes(venue))
    );
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export function automaticCatalog(post, parent, event, detail, extraction, catalog) {
  if (extraction.unresolved.length || extraction.slots.length !== 1)
    throw new Error('Setlist requires manual review');
  const sourceId = uuid(`tweet-${post.id}`);
  const parentId = uuid(`tweet-${parent.id}`);
  const detailId = uuid(
    `automatic-event:${event.id}:${createHash('sha256').update(detail.description).digest('hex')}`
  );
  const eventId = uuid(`event:${event.id}`);
  const sameEvent = catalog.events.find((e) => e.eventernoteUrl === event.detailUrl);
  if (sameEvent)
    throw new Error('Existing event requires manual review; automatic updates never overwrite it');
  const evidence = [{ sourceId: detailId, quote: detail.title }];
  let format = 'unknown';
  let organizerRole = 'unknown';
  const occasions = [];
  if (/ツーマン|2マン|two.?man|vs.?ピュアリーモンスター/i.test(detail.title)) format = 'twoman';
  else if (/対バン/.test(detail.description)) format = 'taiban';
  if (format !== 'unknown')
    evidence.push({
      sourceId: detailId,
      fieldPath: 'format',
      quote: format === 'twoman' ? detail.title : '対バン'
    });
  if (detail.description.includes('ゲスト：ピュアリーモンスター')) {
    organizerRole = 'guest';
    evidence.push({
      sourceId: detailId,
      fieldPath: 'organizerRole',
      quote: 'ゲスト：ピュアリーモンスター'
    });
  }
  if (/ピュアリーモンスター.*定期/.test(detail.title)) occasions.push('regular');
  if (/ピュアリーモンスター.*(?:リリース|発売記念)/.test(detail.title))
    occasions.push('release event');
  for (const occasion of occasions)
    evidence.push({ sourceId: detailId, fieldPath: `occasions.${occasion}`, quote: detail.title });
  if (format === 'unknown' && organizerRole === 'unknown' && !occasions.length)
    throw new Error('Event classification requires manual review');
  const entries = extraction.slots[0].entries.map((e) => ({
    ...e,
    evidence: e.evidence.map((v) => ({ ...v, sourceId }))
  }));
  const usedSongs = catalog.songs.filter((s) => entries.some((e) => e.songId === s.id));
  const releaseSourceIds = new Set(
    usedSongs.flatMap((s) => (s.releaseEvidence ?? []).map((e) => e.sourceId))
  );
  const sources = [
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
    },
    {
      id: detailId,
      kind: 'eventernote',
      url: event.detailUrl,
      title: detail.title,
      excerpt: `${detail.title}\n${detail.description}`,
      mediaUrls: []
    },
    ...catalog.sources.filter((s) => releaseSourceIds.has(s.id))
  ];
  return {
    version: 1,
    members: catalog.members,
    songs: usedSongs,
    artists: [],
    sources,
    events: [
      {
        id: eventId,
        title: event.title,
        date: event.date,
        venueName: detail.venue ?? event.venue,
        region: '',
        ...(detail.doorsTime ? { doorsAt: `${event.date}T${detail.doorsTime}:00+09:00` } : {}),
        ...(detail.startTime ? { startsAt: `${event.date}T${detail.startTime}:00+09:00` } : {}),
        eventernoteUrl: event.detailUrl,
        officialUrl: detail.relatedLinks.find((u) => !/twitter|x\.com/.test(new URL(u).hostname)),
        format,
        organizerRole,
        occasions,
        access: 'unknown',
        status: 'completed',
        version: 0,
        evidence
      }
    ],
    performances: [
      {
        id: uuid(`performance:${post.id}:0`),
        eventId,
        label: '',
        entries,
        participation: [],
        durationBasis: 'unknown',
        completeness: 'complete',
        status: 'published',
        revisionId: null,
        revisionNumber: 0,
        sourceSlots: [{ sourceId, slotIndex: 0 }],
        sourceIds: sources.map((s) => s.id),
        evidence: [{ sourceId, fieldPath: 'completeness', quote: post.text }],
        notes: '',
        updatedAt: new Date().toISOString()
      }
    ],
    updatedAt: new Date().toISOString()
  };
}
