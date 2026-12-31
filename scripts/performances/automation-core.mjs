import { createHash } from 'node:crypto';
import { parseTitleAnnotations } from './version.mjs';

export const uuid = (value) => {
  const h = createHash('sha256').update(value).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const HOUR = 3600000;
const jst = (date, time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return Date.parse(`${date}T00:00:00+09:00`) + hours * HOUR + minutes * 60000;
};

/** The real moment of times like 24:30 or 9:30, written in Japanese time. */
const momentOf = (date, time) =>
  `${new Date(jst(date, time) + 9 * HOUR).toISOString().slice(0, 19)}+09:00`;

const japaneseDate = (time) => new Date(time + 9 * HOUR).toISOString().slice(0, 10);

const startOf = ({ date, startTime }) =>
  /^\d{1,2}:\d{2}$/.test(startTime ?? '') ? jst(date, startTime) : null;
const beginOf = (event) => startOf(event) ?? jst(event.date, '00:00');

/** Whether a live had begun when this was posted, at most so many days before in Japan. */
function hadBegun(event, { postedAt }, days = 1) {
  const posted = Date.parse(postedAt);
  return (
    posted >= beginOf(event) &&
    event.date >= japaneseDate(posted - days * 24 * HOUR)
  );
}

export function nextSetlistCheck(event) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.date ?? '')) throw new Error('Invalid event date');
  const start = event.startTime ?? '';
  const end = event.endTime ?? '';
  if ((!end && /^2[23]:/.test(start)) || (!start && /^0?[0-6]:/.test(end))) return null;
  if (end) {
    const overnight = start && jst(event.date, end) <= jst(event.date, start);
    return new Date(jst(event.date, end) + (overnight ? 24 * HOUR : 0)).toISOString();
  }
  return new Date(
    start ? jst(event.date, start) + 3 * HOUR : jst(event.date, '22:00')
  ).toISOString();
}

export function retryAfterMiss(dueAt, now) {
  const elapsed = now.getTime() - Date.parse(dueAt);
  if (elapsed >= 72 * HOUR) return null;
  return new Date(now.getTime() + (elapsed < 14 * HOUR ? 50 / 60 : 6) * HOUR).toISOString();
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

export const IMAGE_ATTACHED = 'Attached image requires manual review.';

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
  let competition = false;
  for (const line of lines) {
    if (/^応援合戦[📣📢!！]*$/u.test(line)) {
      unresolved.push(`プログラム見出しを確認: ${line}`);
      continue;
    }
    if (line === '競技') {
      competition = true;
      continue;
    }
    if (/^[①-⑳]$/u.test(line)) continue;
    const parsed = parseTitleAnnotations(line);
    const title = parsed.title.replace(/^(?:[①-⑳]|\d+[.．、]\s*)/u, '').trim();
    const song = songs.get(title.normalize('NFKC').toLocaleLowerCase());
    if (competition && !song) {
      unresolved.push(`競技プログラムを確認: ${line}`);
      continue;
    }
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
  if (post.mediaUrls.length) unresolved.push(IMAGE_ATTACHED);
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
    .replace(/&amp;/gi, '&')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

export const QUEUED_NOTE = 'Eventernoteから自動作成。内容を確認して公開してください。';

const OTHER_LIVE = '明日|あした|翌日|次回|次の(?:ライブ|公演|イベント|定期)|今度|昨日|先日|前回';
const FIRST_NAMES = {
  momo: 'もも',
  moeno: 'もえの',
  reina: 'れいな',
  arisa: 'ありさ',
  shiori: 'しおり',
  rina: 'りな',
  ayumi: 'あゆみ'
};
const namesOf = (member) =>
  [member.name, member.nameKana, member.nickname, FIRST_NAMES[member.id]]
    .filter(Boolean)
    .map((name) => name.normalize('NFKC').replace(/\s/g, ''));

export function automaticDraftCandidate(queued, post, parent, extraction, catalog) {
  const sourceId = uuid(`tweet-${post.id}`);
  const parentId = uuid(`tweet-${parent.id}`);
  const candidate = structuredClone(queued);
  candidate.entries = extraction.slots
    .flatMap((slot) => slot.entries)
    .map((entry) => ({
      ...entry,
      evidence: entry.evidence.map((item) => ({ ...item, sourceId }))
    }));
  candidate.sourceIds = [...new Set([...candidate.sourceIds, sourceId, parentId])];
  candidate.sourceSlots = extraction.slots.length ? [{ sourceId, slotIndex: 0 }] : [];
  candidate.notes = extraction.unresolved.length
    ? `確認事項: ${extraction.unresolved.join(' / ')}`
    : '自動取得したセットリストです。公演情報・会場・分類を確認して公開してください。';
  if (parent.authorId !== post.authorId) return candidate;
  const statements = parent.text
    .split(new RegExp(`[\\r\\n。！？!?]+|(?=次は|${OTHER_LIVE})`))
    .map((line) => line.trim())
    .filter(Boolean);
  const anyName = catalog.members
    .flatMap(namesOf)
    .map((name) => name.replace(/[^\p{L}\p{N}]/gu, '\\$&'))
    .join('|');
  const absence = new RegExp(
    `^(?:ちゃん|さん)?(?:(?:${anyName})(?:ちゃん|さん)?)*(?:が|は)?(?:おやすみ|お休み|欠席|休演|不参加)` +
      '(だった(?=んで|ので|のに|けど|ため|$|[、,])|(?=の|で|し(?:て|ま)|$|[、,]))'
  );
  let otherEvent = false;
  let afterNext = false;
  for (const statement of statements) {
    if (/今日|本日|今回/.test(statement)) otherEvent = afterNext = false;
    if (new RegExp(`予定|${OTHER_LIVE}`).test(statement)) otherEvent = true;
    if (/^次は/.test(statement)) {
      afterNext = true;
      continue;
    }
    if (otherEvent) continue;
    const compact = statement.normalize('NFKC').replace(/\s/g, '');
    const named = catalog.members.filter((member) =>
      namesOf(member).some((name) => compact.includes(name))
    );
    const absent =
      afterNext || /ではな|じゃな|ません|取り消|撤回/.test(statement)
        ? []
        : named.filter((member) =>
            namesOf(member).some((name) => {
              const index = compact.indexOf(name);
              const ending =
                index < 0 ? null : compact.slice(index + name.length).match(absence)?.[1];
              return (
                ending === '' ||
                (ending && /(?:今日|本日|今回)[はも、]?$/.test(compact.slice(0, index)))
              );
            })
          );
    const speaksOfAbsence = named.length
      ? /おやすみ|お休み|欠席|休演|不参加/.test(compact)
      : /お休み|欠席|休演|不参加/.test(compact);
    if (
      (speaksOfAbsence && (!absent.length || absent.length < named.length)) ||
      /[1-9１-９][人名](?:での?|の)(?:出演|パフォーマンス|ステージ)/.test(statement)
    )
      candidate.notes += `\n参加状況を確認: ${statement}`;
    for (const member of absent) {
      const existing = candidate.participation.find((item) => item.memberId === member.id);
      if (existing) {
        if (
          existing.actualStatus === 'unknown' &&
          existing.announcedStatus === 'absent' &&
          existing.scope === 'event'
        ) {
          existing.actualStatus = 'absent';
          existing.evidence.push({ sourceId: parentId, quote: statement });
        }
        continue;
      }
      candidate.participation.push({
        memberId: member.id,
        announcedStatus: 'unknown',
        actualStatus: 'absent',
        reason: '',
        scope: 'event',
        evidence: [{ sourceId: parentId, quote: statement }]
      });
    }
  }
  return candidate;
}

/** Lives this many days back can still be meant by a late setlist, so they keep a match from being certain. */
const LATE_DAYS = 3;

/**
 * The live that a setlist and the post it answers belong to: both came after its start, on the same or the next day.
 * Of several lives with a fitting title, those with another setlist of their own are out, and the one that is left
 * has to be the latest of them and over. In every other case the choice is the owner's.
 */
function certainLive(post, parent, lives, hasOwnSetlist) {
  const recent = lives.filter(
    (live) => hadBegun(live, post, LATE_DAYS) && hadBegun(live, parent, LATE_DAYS)
  );
  const isAlone = recent.length === 1;
  const [live, ...others] = isAlone ? recent : recent.filter((item) => !hasOwnSetlist(item));
  if (!live || others.length || !hadBegun(live, post)) return null;
  if (isAlone) return live;
  const isLatest = recent.every((item) => beginOf(item) <= beginOf(live));
  const end = nextSetlistCheck(live);
  return isLatest && end && Date.parse(post.postedAt) >= Date.parse(end) ? live : null;
}

/** Lives of the day whose title holds the series that the recap starts with, at the hall that it names. */
function seriesAtHall(recap, firstLine, events) {
  const series = normalize(firstLine.split(/[〜～~∼]/).find((part) => part.trim()));
  if (series.length < 10 || series === normalize('ピュアリーモンスター')) return [];
  const text = normalize(recap.text);
  const lives = events.filter((event) => {
    const hall = normalize(event.venue?.replace(/[(（][^)）]*[)）]/g, ''));
    return (
      event.date === japaneseDate(Date.parse(recap.postedAt)) &&
      normalize(event.title).includes(series) &&
      hall.length >= 4 &&
      text.includes(hall)
    );
  });
  return lives.length === 1 ? lives : [];
}

export function matchDraftEvent(post, parent, events, hasOwnSetlist = () => false) {
  const exact = matchAutomaticEvent(post, parent, events, hasOwnSetlist);
  if (exact) return exact;
  if (!parent || parent.authorId !== post.authorId) return null;
  const firstLine = parent.text.split(/\r?\n/).find((line) => line.trim()) ?? '';
  const heading = normalize(firstLine);
  const recapText = normalize(parent.text.replace(/さん(?=定期公演)/g, ''));
  const candidates = events.filter((event) => {
    const parts = event.title
      .split(/[〜～~]/)
      .map(normalize)
      .filter((part) => part.length >= 6);
    const multiline =
      parts.length >= 2 &&
      parts.every((part) => recapText.includes(part)) &&
      normalize(event.venue ?? '').length >= 4 &&
      recapText.includes(normalize(event.venue));
    return (
      normalize(event.title).length >= 6 &&
      (normalize(parent.text).includes(normalize(event.title)) ||
        (heading.length >= 10 && normalize(event.title).includes(heading)) ||
        multiline)
    );
  });
  return candidates.length
    ? certainLive(post, parent, candidates, hasOwnSetlist)
    : certainLive(post, parent, seriesAtHall(parent, firstLine, events), hasOwnSetlist);
}

export function automaticEventDraft(
  event,
  now = new Date(),
  performanceId = uuid(`automation-queue:${event.id}`)
) {
  if (!event.title || !event.venue || !/^\d{4}-\d{2}-\d{2}$/.test(event.date))
    throw new Error('Event title, date and venue require review');
  const sourceId = uuid(`eventernote-listing:${event.id}`);
  const eventId = uuid(`event:${event.id}`);
  return {
    event: {
      id: eventId,
      title: event.title,
      date: event.date,
      venueName: event.venue,
      region: '',
      format: 'unknown',
      organizerRole: 'unknown',
      occasions: [],
      access: 'unknown',
      status:
        event.date < new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10)
          ? 'completed'
          : 'scheduled',
      ...(event.doorsTime ? { doorsAt: momentOf(event.date, event.doorsTime) } : {}),
      ...(event.startTime ? { startsAt: momentOf(event.date, event.startTime) } : {}),
      eventernoteUrl: event.detailUrl,
      version: 0,
      evidence: [
        { sourceId, quote: event.title },
        { sourceId, fieldPath: 'venueName', quote: event.venue }
      ]
    },
    performance: {
      id: performanceId,
      eventId,
      label: '',
      status: 'draft',
      revisionId: null,
      revisionNumber: 0,
      entries: [],
      participation: [],
      durationBasis: 'unknown',
      completeness: 'unknown',
      sourceSlots: [],
      sourceIds: [sourceId],
      evidence: [],
      notes: QUEUED_NOTE,
      updatedAt: now.toISOString()
    },
    sources: [
      {
        id: sourceId,
        kind: 'eventernote',
        url: event.detailUrl,
        title: event.title,
        excerpt: `${event.title}\n${event.date}\n${event.venue}`,
        mediaUrls: []
      }
    ],
    songs: [],
    artists: [],
    expectedEventVersion: 0
  };
}

/** What of a listing can move a live, and is followed by its waiting draft. */
export const LISTED = ['title', 'date', 'venue', 'startTime', 'endTime'];

/**
 * The untouched draft of a live after its listing changed, null when it says so already. `event.moved` names what
 * changed there. Everything else stays as it is in the draft, because the owner may have corrected it.
 */
export function movedDraft(draft, event, now = new Date()) {
  const has = (...keys) => keys.some((key) => event.moved?.includes(key));
  const fresh = automaticEventDraft(event, now);
  const { doorsAt, startsAt, ...kept } = draft.event;
  const title = has('title') ? fresh.event.title : kept.title;
  const venueName = has('venue') ? fresh.event.venueName : kept.venueName;
  const times = has('date', 'startTime', 'endTime')
    ? { date: fresh.event.date, doorsAt: fresh.event.doorsAt, startsAt: fresh.event.startsAt }
    : { date: kept.date, doorsAt, startsAt };
  const moment = (value) => (value ? Date.parse(value) : null);
  if (
    title === kept.title &&
    venueName === kept.venueName &&
    times.date === kept.date &&
    moment(times.doorsAt) === moment(doorsAt) &&
    moment(times.startsAt) === moment(startsAt)
  )
    return null;
  const [listing] = fresh.sources;
  // A stored source never changes, so the corrected listing is a source of its own.
  const id = uuid(`${listing.id}:${listing.excerpt}:${fresh.event.startsAt ?? ''}`);
  const others = (items, key) => (items ?? []).filter((item) => item[key] !== listing.id);
  return {
    ...draft,
    event: {
      ...kept,
      title,
      date: times.date,
      venueName,
      ...(times.doorsAt ? { doorsAt: times.doorsAt } : {}),
      ...(times.startsAt ? { startsAt: times.startsAt } : {}),
      evidence: [
        ...others(kept.evidence, 'sourceId').filter(
          ({ fieldPath }) => fieldPath && fieldPath !== 'venueName'
        ),
        ...fresh.event.evidence.map((item) => ({ ...item, sourceId: id }))
      ]
    },
    performance: {
      ...draft.performance,
      sourceIds: [...draft.performance.sourceIds.filter((item) => item !== listing.id), id]
    },
    sources: [...others(draft.sources, 'id'), { ...listing, id }]
  };
}

/** What keeps the matched live from being certain: no start time, or a draft made before the live was moved. */
export function matchDoubts(event, draftEvent) {
  const start = startOf(event);
  if (start === null) return ['The start time of the live is unknown'];
  const isMoved =
    draftEvent.date !== event.date ||
    draftEvent.venueName !== event.venue ||
    Date.parse(draftEvent.startsAt) !== start;
  return isMoved ? ['The live was moved after the draft was made'] : [];
}

export function matchAutomaticEvent(post, parent, events, hasOwnSetlist = () => false) {
  if (!parent || parent.authorId !== post.authorId) return null;
  const text = normalize(parent.text);
  const candidates = events.filter((event) => {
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
  return certainLive(post, parent, candidates, hasOwnSetlist);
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
