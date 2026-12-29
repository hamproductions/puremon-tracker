import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, isApiConfigured } from '~/lib/api';
import { xSearchUrl } from '~/utils/xSearch';
import { usePerformanceToday } from './usePerformanceToday';

export interface UpcomingPerformance {
  id: string;
  title: string;
  date: string;
  venueName: string;
  startTime: string | null;
  eventernoteUrl: string | null;
}

async function fetchUpcomingPerformances(): Promise<UpcomingPerformance[]> {
  if (!isApiConfigured) return [];
  const data = await api<unknown>('/rpc/get_upcoming_performances');
  return Array.isArray(data) ? (data as UpcomingPerformance[]) : [];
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

const AWAITING_DAYS = 7;
const WITHOUT_SETLIST = /^(?!.*(?:ライブ|live)).*(?:チェキ会|撮影会|サイン会|特典会)/i;

export function awaitingSetlist(performances: UpcomingPerformance[], today: string) {
  return performances
    .filter(({ date, title }) => {
      const days = daysUntil(date, today);
      return days < 0 && days >= -AWAITING_DAYS && !WITHOUT_SETLIST.test(title);
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function setlistPostsUrl(date: string) {
  const lastDay = new Date(Date.parse(date) + 2 * 86_400_000).toISOString().slice(0, 10);
  return xSearchUrl(`#ピュアモンセトリ since:${date} until:${lastDay}`);
}
