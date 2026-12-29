import { useMemo } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { usePageContext } from 'vike-react/usePageContext';
import { isApiConfigured } from '~/lib/api';
import {
  fetchGroupEvents,
  mergeEvents,
  readEvent,
  type GroupEvent,
  type RecentGroupEvents
} from './events';

const NONE: RecentGroupEvents = { fromYear: 0, events: [], olderYears: [] };

function combine(results: UseQueryResult<GroupEvent[]>[]) {
  return {
    events: results.flatMap((result) => result.data ?? []),
    answered: results.map((result) => result.isSuccess),
    loading: results.some((result) => result.isPending),
    failed: results.some((result) => result.isError),
    retry: () => results.forEach((result) => result.isError && void result.refetch())
  };
}

/**
 * The events that the page brought, and those of the older years that somebody has opened. `all` asks for every year at
 * once, for a search.
 */
export function useGroupEvents({ years = [], all = false }: { years?: number[]; all?: boolean }) {
  const { data } = usePageContext() as { data?: { groupEvents?: RecentGroupEvents | null } };
  const recent = data?.groupEvents ?? NONE;
  const older = years.filter((year) => recent.olderYears.some((item) => item.year === year));
  const wanted: (number | 'all')[] = !isApiConfigured ? [] : all ? ['all'] : older;
  const {
    events: loaded,
    answered,
    loading,
    failed,
    retry
  } = useQueries({
    queries: wanted.map((year) => ({
      queryKey: ['group-events', year],
      queryFn: () => fetchGroupEvents(year),
      staleTime: 60 * 60_000
    })),
    combine
  });
  const events = useMemo(() => mergeEvents(recent.events.map(readEvent), loaded), [recent, loaded]);
  const isLoaded = (year: number) =>
    year >= recent.fromYear ||
    wanted.some((item, index) => (item === 'all' || item === year) && answered[index]);
  return {
    events,
    fromYear: recent.fromYear,
    olderYears: recent.olderYears,
    isLoaded,
    loading,
    failed,
    retry
  };
}
