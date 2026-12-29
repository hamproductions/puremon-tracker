import { isMedia, type GroupEvent } from '~/features/events/events';
import type { ArchiveRecord } from './ArchiveMonth';
import { formatTime } from './format';

export type ArchiveItem = { id: string; at: string } & (
  | { record: ArchiveRecord; event?: undefined }
  | { event: GroupEvent; record?: undefined }
);

export interface ArchiveMonthData {
  month: string;
  /** Lives with a setlist and other dates in one order, the latest first. */
  items: ArchiveItem[];
  records: ArchiveRecord[];
  media: GroupEvent[];
  count: string;
}

const clock = (time = '') => (time ? time.padStart(5, '0') : '');

function recordItem(record: ArchiveRecord): ArchiveItem {
  const { performance, event } = record;
  const start = formatTime(performance.scheduledStart ?? event.startsAt);
  return { id: performance.id, at: `${event.date} ${clock(start)}`, record };
}

export function monthCount(lives: number, others: number, media: number) {
  if (lives + others === 0) return `テレビ・ラジオなど${media}件`;
  return [lives ? `${lives}公演` : '', others ? `イベント${others}件` : '']
    .filter(Boolean)
    .join('・');
}

export function groupByMonth(records: ArchiveRecord[], events: GroupEvent[]): ArchiveMonthData[] {
  const months = new Map<string, { records: ArchiveRecord[]; events: GroupEvent[] }>();
  const of = (date: string) => {
    const key = date.slice(0, 7);
    const month = months.get(key) ?? { records: [], events: [] };
    months.set(key, month);
    return month;
  };
  for (const record of records) of(record.event.date).records.push(record);
  for (const event of events) of(event.date).events.push(event);
  return [...months.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, { records: lives, events: dates }]) => {
      const media = dates.filter((event) => isMedia(event.kind));
      const shown = dates.filter((event) => !isMedia(event.kind));
      const withoutSetlist = shown.filter((event) => event.kind === 'live').length;
      const items = [
        ...lives.map(recordItem),
        ...shown.map((event) => ({
          id: event.id,
          at: `${event.date} ${clock(event.startTime)}`,
          event
        }))
      ].sort((a, b) => b.at.localeCompare(a.at));
      return {
        month,
        items,
        records: lives,
        media,
        count: monthCount(
          lives.length + withoutSetlist,
          shown.length - withoutSetlist,
          media.length
        )
      };
    });
}
