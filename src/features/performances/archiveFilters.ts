import { kindLabel, type GroupEvent } from '~/features/events/events';
import type { PerformanceCatalog } from '~/types/performance';
import {
  getPerformanceVenue,
  getPublishedPerformances,
  normalizePerformanceSearch
} from './format';

export interface PerformanceFilters {
  query: string;
  month: string;
  format: string;
  role: string;
  occasion: string;
}

export const EMPTY_FILTERS: PerformanceFilters = {
  query: '',
  month: '',
  format: '',
  role: '',
  occasion: ''
};

function searchValue(search: Record<string, string | string[] | undefined>, key: string) {
  const value = search[key];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function readFilters(
  search: Record<string, string | string[] | undefined>
): PerformanceFilters {
  return {
    query: searchValue(search, 'q'),
    month: searchValue(search, 'month'),
    format: searchValue(search, 'format'),
    role: searchValue(search, 'role'),
    occasion: searchValue(search, 'occasion')
  };
}

export function serializeFilters(filters: PerformanceFilters) {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.month) params.set('month', filters.month);
  if (filters.format) params.set('format', filters.format);
  if (filters.role) params.set('role', filters.role);
  if (filters.occasion) params.set('occasion', filters.occasion);
  return params.toString();
}

export function matchesFilters(catalog: PerformanceCatalog, filters: PerformanceFilters) {
  const query = normalizePerformanceSearch(filters.query);
  const songsById = new Map(catalog.songs.map((song) => [song.id, song]));
  return getPublishedPerformances(catalog).filter((performance) => {
    const event = catalog.events.find((candidate) => candidate.id === performance.eventId);
    if (!event) return false;
    if (filters.month && !event.date.startsWith(filters.month)) return false;
    if (filters.format && event.format !== filters.format) return false;
    if (filters.role && event.organizerRole !== filters.role) return false;
    if (filters.occasion && !event.occasions.includes(filters.occasion)) return false;
    if (!query) return true;
    const songText = performance.entries
      .map((entry) => {
        const song = entry.songId ? songsById.get(entry.songId) : undefined;
        return [song?.title, song?.reading, ...(song?.aliases ?? []), entry.rawTitle]
          .filter(Boolean)
          .join(' ');
      })
      .join(' ');
    return normalizePerformanceSearch(
      [
        event.title,
        getPerformanceVenue(performance, event),
        event.region,
        performance.label,
        songText
      ]
        .filter(Boolean)
        .join(' ')
    ).includes(query);
  });
}

/** Events have no format, host or tag, so a filter for those leaves only lives with a setlist. */
export function matchesEvent(event: GroupEvent, filters: PerformanceFilters, query: string) {
  if (filters.format || filters.role || filters.occasion) return false;
  if (filters.month && !event.date.startsWith(filters.month)) return false;
  return (
    !query ||
    normalizePerformanceSearch(
      `${event.title} ${event.venueName} ${kindLabel(event.kind)}`
    ).includes(query)
  );
}
