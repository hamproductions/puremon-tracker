import { useQuery } from '@tanstack/react-query';
import { api, isApiConfigured } from '~/lib/api';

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
  return useQuery({
    queryKey: ['upcoming-performances'],
    queryFn: fetchUpcomingPerformances,
    staleTime: 10 * 60_000,
    retry: false
  });
}

export function useUpcomingPerformances() {
  const { data = [] } = useUpcomingPerformancesQuery();
  return data;
}

export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}
