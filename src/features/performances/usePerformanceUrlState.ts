import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { usePageContext } from 'vike-react/usePageContext';
import { performanceSearch, type PerformanceSearch } from './searchState';

export function usePerformanceUrlState<T>(read: (search: PerformanceSearch) => T) {
  const pageContext = usePageContext();
  const initial = pageContext.data as { performanceSearch?: PerformanceSearch } | undefined;
  const [state, setState] = useState(() => ({
    value: read(initial?.performanceSearch ?? {}),
    ready: false
  }));
  useEffect(() => {
    setState({
      value: read(performanceSearch(pageContext.urlParsed.search)),
      ready: true
    });
  }, [pageContext.urlOriginal, read]);
  const setValue: Dispatch<SetStateAction<T>> = useCallback((value) => {
    setState((current) => ({
      ...current,
      value: typeof value === 'function' ? (value as (previous: T) => T)(current.value) : value
    }));
  }, []);
  return [state.value, setValue, state.ready] as const;
}

function readSearch(search: PerformanceSearch) {
  return search;
}

export function usePerformanceSearch() {
  const [search, , ready] = usePerformanceUrlState(readSearch);
  return [search, ready] as const;
}
