import { EVENT_KINDS, type EventKind } from '../../../scripts/performances/events/kinds.mjs';
import { api } from '~/lib/api';

export type { EventKind };
export type EventStatus = 'scheduled' | 'cancelled' | 'postponed';
export type EventScope = 'all' | 'live' | 'other';

/** A date of the group that has no setlist here. It becomes a performance with the same ID when it gets one. */
export interface GroupEvent {
  id: string;
  date: string;
  endDate?: string;
  kind: EventKind;
  startTime: string;
  title: string;
  venueName: string;
  status: EventStatus;
}

export interface GroupEventDetail {
  id: string;
  eventernoteId?: string;
  officialId?: string;
  title: string;
  date: string;
  endDate?: string;
  venueName: string;
  doorsTime?: string;
  startTime?: string;
  endTime?: string;
  kind: EventKind;
  status: EventStatus;
  performers: string[];
  collections: { id: string; title: string }[];
}

export interface OlderYear {
  year: number;
  lives: number;
  media: number;
  months: number[];
}

type EventRow = [
  id: string,
  date: string,
  kind: EventKind,
  startTime: string,
  title: string,
  venueName: string,
  status?: EventStatus,
  endDate?: string | null
];

export interface RecentGroupEvents {
  fromYear: number;
  events: EventRow[];
  olderYears: OlderYear[];
}

export const readEvent = ([
  id,
  date,
  kind,
  startTime,
  title,
  venueName,
  status = 'scheduled',
  endDate
]: EventRow): GroupEvent => ({
  id,
  date,
  kind,
  startTime,
  title,
  venueName,
  status,
  ...(endDate ? { endDate } : {})
});

export const fetchGroupEvents = async (year: number | 'all') =>
  (await api<EventRow[]>(`/events/${year}`)).map(readEvent);

export const kindLabel = (kind: EventKind) => EVENT_KINDS[kind]?.label ?? EVENT_KINDS.event.label;
export const isMedia = (kind: EventKind) => kind === 'media';
export const isInScope = (kind: EventKind, scope: EventScope) =>
  scope === 'all' || (kind === 'live') === (scope === 'live');

export function mergeEvents(...lists: GroupEvent[][]): GroupEvent[] {
  const events = new Map(lists.flat().map((event) => [event.id, event]));
  return [...events.values()].sort(newestFirst);
}

const startOf = (event: Pick<GroupEvent, 'date' | 'startTime'>) =>
  `${event.date} ${event.startTime ? event.startTime.padStart(5, '0') : ''}`;
const newestFirst = (a: GroupEvent, b: GroupEvent) =>
  startOf(b).localeCompare(startOf(a)) || a.id.localeCompare(b.id);

/** Coming dates with the next one first, and what is over with the latest first. */
export function splitByDay(events: GroupEvent[], today: string) {
  const isComing = (event: GroupEvent) => (event.endDate ?? event.date) >= today;
  return {
    coming: events.filter(isComing).sort((a, b) => newestFirst(b, a)),
    past: events.filter((event) => !isComing(event))
  };
}
