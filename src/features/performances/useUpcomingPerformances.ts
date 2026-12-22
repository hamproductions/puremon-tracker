import { useQuery } from '@tanstack/react-query';
import { getSupabase } from '~/lib/supabase';

export interface UpcomingPerformance {
  id: string;
  title: string;
  date: string;
  venueName: string;
  startTime: string | null;
  eventernoteUrl: string | null;
}

async function fetchUpcomingPerformances(): Promise<UpcomingPerformance[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('get_upcoming_performances');
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as UpcomingPerformance[]) : [];
}

export function useUpcomingPerformances() {
  const { data = [] } = useQuery({
    queryKey: ['upcoming-performances'],
    queryFn: fetchUpcomingPerformances,
    staleTime: 10 * 60_000,
    retry: false
  });
  return data;
}

export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}
