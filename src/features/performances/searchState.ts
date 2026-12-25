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

const DETAIL_PAGE = /^\/(performances|songs)\/[^/]+\/?$/;

export function ignoredSearchKeys(url: URL) {
  const keys = [...new Set(url.searchParams.keys())];
  return DETAIL_PAGE.test(url.pathname) ? keys : keys.filter((key) => !SEARCH_KEYS.has(key));
}

export function performanceSearch(search: PerformanceSearch): PerformanceSearch {
  return Object.fromEntries(Object.entries(search).filter(([key]) => SEARCH_KEYS.has(key)));
}
