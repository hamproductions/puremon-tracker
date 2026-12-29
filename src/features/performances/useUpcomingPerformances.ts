import { useEffect, useRef } from 'react';
import { isNeverLive } from '../../../scripts/performances/events/kinds.mjs';
import { useQuery } from '@tanstack/react-query';
import { api, isApiConfigured } from '~/lib/api';
import type { EventKind, EventStatus } from '~/features/events/events';
import { xSearchUrl } from '~/utils/xSearch';
import { usePerformanceToday } from './usePerformanceToday';

/** Coming dates and those of the last 60 days. `waiting` lives can still get a setlist. */
export interface UpcomingPerformance {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  kind: EventKind;
  status?: EventStatus;
  waiting: boolean;
  /** The date has a page of its own here. */
  page: boolean;
  venueName: string;
  startTime: string | null;
  eventernoteUrl: string | null;
}

async function fetchUpcomingPerformances(): Promise<UpcomingPerformance[]> {
  if (!isApiConfigured) return [];
  const data = await api<unknown>('/rpc/get_upcoming_performances');
  return Array.isArray(data)
    ? (data as UpcomingPerformance[]).map((item) => ({
        ...item,
        kind: item.kind ?? 'live',
        waiting: item.waiting ?? true
      }))
    : [];
}

export function useUpcomingPerformancesQuery() {
  const query = useQuery({
    queryKey: ['upcoming-performances'],
    queryFn: fetchUpcomingPerformances,
    staleTime: 10 * 60_000,
    retry: false
  });
  const { refetch } = query;
  const today = usePerformanceToday();
  const fetchedOn = useRef(today);
  useEffect(() => {
    if (fetchedOn.current === today) return;
    fetchedOn.current = today;
    void refetch();
  }, [today, refetch]);
  return query;
}

export function useUpcomingPerformances() {
  const { data = [] } = useUpcomingPerformancesQuery();
  return data;
}

export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

export function untilLabel(item: Pick<UpcomingPerformance, 'date'>, today: string) {
  const days = daysUntil(item.date, today);
  return days > 0 ? `あと${days}日` : days === 0 ? '今日' : '開催中';
}

export const isComing = (item: Pick<UpcomingPerformance, 'date' | 'endDate'>, today: string) =>
  (item.endDate ?? item.date) >= today;

const AWAITING_DAYS = 7;
const newestFirst = (a: UpcomingPerformance, b: UpcomingPerformance) =>
  b.date.localeCompare(a.date) || (b.startTime ?? '').localeCompare(a.startTime ?? '');

export function awaitingSetlist(performances: UpcomingPerformance[], today: string) {
  return performances
    .filter(({ date, waiting, kind }) => {
      const days = daysUntil(date, today);
      return waiting && !isNeverLive(kind) && days < 0 && days >= -AWAITING_DAYS;
    })
    .sort(newestFirst);
}

/** What was on lately besides the lives, without radio and television. */
export function recentOtherEvents(performances: UpcomingPerformance[], today: string) {
  return performances
    .filter(
      (item) =>
        !isComing(item, today) && !item.waiting && item.kind !== 'live' && item.kind !== 'media'
    )
    .sort(newestFirst);
}

export function setlistPostsUrl(date: string) {
  const lastDay = new Date(Date.parse(date) + 2 * 86_400_000).toISOString().slice(0, 10);
  return xSearchUrl(`#ピュアモンセトリ since:${date} until:${lastDay}`);
}
