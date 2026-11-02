import type {
  EntryKind,
  EventFormat,
  OrganizerRole,
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceRecord,
  SetlistEntry
} from '~/types/performance';

export const EVENT_FORMAT_LABELS: Record<EventFormat, string> = {
  oneman: 'ワンマン',
  twoman: 'ツーマン',
  taiban: '対バン',
  festival: '対バン',
  other: 'その他',
  unknown: '形式未確認'
};

export const ORGANIZER_ROLE_LABELS: Record<OrganizerRole, string> = {
  host: '主催',
  cohost: '共催',
  guest: 'ゲスト',
  unknown: '主催区分未確認'
};

export const LENGTH_LABELS = {
  full: 'フル',
  half: '1ハーフ',
  one_chorus: '1コーラス',
  short: 'ショート',
  other: 'その他の長さ',
  unspecified: '長さ未確認'
} as const;

export const COVER_LABELS = {
  original: 'オリジナル',
  cover: 'カバー',
  unknown: 'カバー区分未確認'
} as const;

export const ENTRY_KIND_LABELS: Record<EntryKind, string> = {
  song: '楽曲',
  mc: 'MC',
  se: 'SE',
  interlude: 'インタールード',
  unknown: '内容未確認'
};

const OCCASION_LABELS: Record<string, string> = {
  anniversary: '周年',
  birthday: '誕生日',
  'release event': 'リリースイベント',
  regular: '定期公演',
  seasonal: '季節イベント'
};

export function getOccasionLabel(value: string): string {
  const normalized = value.normalize('NFKC').trim().toLowerCase();
  return OCCASION_LABELS[normalized] ?? value.trim();
}

export function normalizePerformanceSearch(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase('ja-JP').replace(/\s+/g, ' ');
}

export function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00+09:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'Asia/Tokyo'
  }).format(date);
}

export function formatTime(value?: string): string | undefined {
  if (!value) return undefined;
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo'
  }).format(date);
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ja-JP', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Tokyo'
  }).format(date);
}

export function getPerformanceTimeLabel(
  performance: Pick<PerformanceRecord, 'scheduledStart'>,
  event: Pick<PerformanceEvent, 'startsAt'>
): string | undefined {
  const stageStart = formatTime(performance.scheduledStart);
  if (stageStart) return `出演 ${stageStart}`;
  const eventStart = formatTime(event.startsAt);
  return eventStart ? `開演 ${eventStart}` : undefined;
}

export function getEvent(
  catalog: PerformanceCatalog,
  eventId: string
): PerformanceEvent | undefined {
  return catalog.events.find((event) => event.id === eventId);
}

export function getPerformanceVenue(
  performance: Pick<PerformanceRecord, 'stageVenueName'>,
  event: Pick<PerformanceEvent, 'venueName'>
): string {
  return humanizeVenueName(performance.stageVenueName?.trim() || event.venueName);
}

function humanizeVenueName(value: string): string {
  return value
    .replace(/^!_\s*/, '')
    .replace(/\s*\(/g, '（')
    .replace(/\)/g, '）')
    .trim();
}

export function getSongTitle(catalog: PerformanceCatalog, entry: SetlistEntry): string {
  return (
    catalog.songs.find((song) => song.id === entry.songId)?.title || entry.rawTitle || '曲名未確認'
  );
}

function performanceTimeValue(value: string | undefined, date: string): number {
  if (!value) return 0;
  const timestamp = Date.parse(/^\d{2}:\d{2}$/.test(value) ? `${date}T${value}:00+09:00` : value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function getPublishedPerformances(catalog: PerformanceCatalog): PerformanceRecord[] {
  return catalog.performances
    .filter((performance) => performance.status === 'published')
    .sort((a, b) => {
      const recordA = getEvent(catalog, a.eventId);
      const recordB = getEvent(catalog, b.eventId);
      const eventA = recordA?.date ?? '';
      const eventB = recordB?.date ?? '';
      return (
        eventB.localeCompare(eventA) ||
        performanceTimeValue(b.scheduledStart ?? recordB?.startsAt, eventB) -
          performanceTimeValue(a.scheduledStart ?? recordA?.startsAt, eventA)
      );
    });
}

export function getPerformanceSources(catalog: PerformanceCatalog, performance: PerformanceRecord) {
  const sourceIds = new Set(performance.sourceIds);
  const releaseSourceIds = new Set(
    catalog.songs.flatMap((song) =>
      (song.releaseEvidence ?? []).map((evidence) => evidence.sourceId)
    )
  );
  const event = catalog.events.find((candidate) => candidate.id === performance.eventId);
  const eventSourceIds = new Set(
    [...(event?.evidence ?? []), ...(performance.evidence ?? [])].map(
      (evidence) => evidence.sourceId
    )
  );
  for (const entry of performance.entries) {
    for (const evidence of entry.evidence) {
      sourceIds.add(evidence.sourceId);
      eventSourceIds.add(evidence.sourceId);
    }
  }
  return catalog.sources.filter(
    (source) =>
      sourceIds.has(source.id) &&
      (!releaseSourceIds.has(source.id) ||
        eventSourceIds.has(source.id) ||
        source.url === event?.officialUrl)
  );
}

export function getEntrySources(catalog: PerformanceCatalog, entry: SetlistEntry) {
  const sourceIds = new Set(entry.evidence.map((evidence) => evidence.sourceId));
  return catalog.sources.filter((source) => sourceIds.has(source.id));
}

export function sourceUrlIsHttp(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getMonthOptions(catalog: PerformanceCatalog): string[] {
  return [...new Set(catalog.events.map((event) => event.date.slice(0, 7)).filter(Boolean))].sort(
    (a, b) => b.localeCompare(a)
  );
}

export function getPublishedEvents(catalog: PerformanceCatalog): PerformanceEvent[] {
  const eventIds = new Set(
    getPublishedPerformances(catalog).map((performance) => performance.eventId)
  );
  return catalog.events.filter((event) => eventIds.has(event.id));
}

export function getEntryMembers(catalog: PerformanceCatalog, entry: SetlistEntry) {
  const memberIds = new Set(entry.memberIds);
  return catalog.members.filter((member) => memberIds.has(member.id));
}

export function getEntryArtists(catalog: PerformanceCatalog, entry: SetlistEntry) {
  const artistIds = new Set(entry.artistIds);
  return catalog.artists.filter((artist) => artistIds.has(artist.id));
}
