export type PerformanceSearch = Record<string, string | string[] | undefined>;

export const SEARCH_KEYS = new Set([
  'q',
  'month',
  'format',
  'role',
  'occasion',
  'view',
  'from',
  'entry'
]);

export function performanceSearch(search: PerformanceSearch): PerformanceSearch {
  return Object.fromEntries(Object.entries(search).filter(([key]) => SEARCH_KEYS.has(key)));
}
