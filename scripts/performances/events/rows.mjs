import { createHash } from 'node:crypto';
import roster from '../../../data/performances/event-members.json' with { type: 'json' };
import reviews from '../../../data/performances/event-reviews.json' with { type: 'json' };
import { eventKind } from './kind.mjs';
import { EVENT_KINDS } from './kinds.mjs';
import { announcedTimes } from './official.mjs';

export const GROUP = 'ピュアリーモンスター';
const eventernoteName = new Map(
  roster.members.map(({ name, eventernote }) => [eventernote ?? name, name])
);
const memberNames = roster.members.map(({ name }) => name);

/** Stays the same for ever, also as the ID of the setlist if the event gets one. */
export const eventUuid = (source, number) =>
  `${source === 'eventernote' ? 'e7e00000' : '0ff1c1a0'}-0000-8000-8000-${String(number).padStart(12, '0')}`;

const STATUS = /【\s*(?:開催|公演|イベント)?\s*(中止|延期)[^】]*】/u;
const WITH_LAST_DAY = new Set(['stage', 'reading', 'media']);

const readable = (title) =>
  title.replaceAll('｢', '「').replaceAll('｣', '」').replace(STATUS, '').replace(/\s+/g, ' ').trim();

export function statusOf(...titles) {
  const found = titles.map((title) => title?.match(STATUS)?.[1]).find(Boolean);
  return found ? (found === '中止' ? 'cancelled' : 'postponed') : 'scheduled';
}

function announcedMembers(title, text) {
  const lines = text.normalize('NFKC').split('\n');
  return memberNames.filter((name) => {
    const pattern = new RegExp([...name].join('\\s*'), 'u');
    return (
      pattern.test(title) ||
      lines.some(
        (line, index) =>
          pattern.test(line) &&
          /出演|ゲスト|登場|登壇|パーソナリティ|メンバー/u.test(
            `${lines[index - 1] ?? ''} ${line}`
          ) &&
          !/欠席|不参加|お休み|休演|欠場|見合わせ/u.test(line)
      )
    );
  });
}

function performersOf(detail, official, announcement) {
  const listed = detail?.performers?.length
    ? detail.performers.map((name) => eventernoteName.get(name) ?? name)
    : [...(official?.groups ?? []), ...announcedMembers(official?.title ?? '', announcement)];
  const rank = (name) => (name === GROUP ? 0 : memberNames.includes(name) ? 1 : 2);
  return [...new Set(listed)].filter(Boolean).sort((a, b) => rank(a) - rank(b));
}

const fingerprint = (...values) =>
  createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 12);

/** Changes when a source changes what it says about an event. */
export const listedAs = {
  eventernote: ({ title, date, venue, doorsTime, startTime, endTime }) =>
    fingerprint(title, date, venue, doorsTime, startTime, endTime),
  official: ({ title, date, endDate, venue, tag }) => fingerprint(title, date, endDate, venue, tag)
};

const review = (list, event, official) =>
  list.find(
    (item) =>
      (item.eventernoteId && item.eventernoteId === event?.id) ||
      (item.officialId && !event && item.officialId === official?.id)
  );

export const reviewedOfficialId = (eventernoteId) =>
  reviews.sameEvent.find((item) => item.eventernoteId === eventernoteId)?.officialId;
export const isDuplicate = {
  eventernote: (id) => reviews.duplicates.some((item) => item.eventernoteId === id),
  official: (id) => reviews.duplicates.some((item) => item.officialId === id)
};

/**
 * One event from its Eventernote listing, its entry on the official schedule, or both. Eventernote has the times and
 * who takes part, so it comes first. `basis` says where the kind is from.
 */
export function eventRow({ event, detail, official, announcement = '', liveSeries }) {
  const text = [detail?.description, announcement].filter(Boolean).join('\n');
  const title = readable(event?.title ?? official.title);
  const reviewed = review(reviews.kinds, event, official);
  const { kind, basis } = reviewed
    ? { kind: reviewed.kind, basis: 'reviewed' }
    : eventKind({
        title: event?.title ?? official.title,
        officialTitle: official?.title,
        officialTag: official?.tag,
        text,
        liveSeries
      });
  if (!EVENT_KINDS[kind]) throw new Error(`Unknown kind of event: ${kind}`);
  const known = (venue) => (venue && venue !== '未定' ? venue : '');
  const times =
    event?.startTime || event?.doorsTime
      ? { doorsTime: event.doorsTime, startTime: event.startTime }
      : kind === 'media'
        ? { doorsTime: null, startTime: null }
        : announcedTimes(announcement);
  return {
    id: event ? eventUuid('eventernote', event.id) : eventUuid('official', official.id),
    eventernoteId: event?.id ?? null,
    officialId: official?.id ?? null,
    title,
    date: event?.date ?? official.date,
    endDate: !event && WITH_LAST_DAY.has(kind) ? (official.endDate ?? null) : null,
    venue: known(detail?.venue ?? event?.venue) || known(official?.venue),
    doorsTime: times.doorsTime ?? null,
    startTime: times.startTime ?? null,
    endTime: event?.endTime ?? null,
    kind,
    basis,
    status: statusOf(event?.title, official?.title),
    performers: performersOf(detail, official, announcement),
    listed: {
      ...(event ? { eventernote: listedAs.eventernote(event) } : {}),
      ...(official ? { official: listedAs.official(official) } : {})
    }
  };
}
