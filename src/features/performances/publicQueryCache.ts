import type { QueryClient } from '@tanstack/react-query';
import { isPerformanceCatalog } from './catalogData';
import type { PerformanceRecord } from '~/types/performance';

const KEY = 'puremon:public-performance-cache:v1';
const MAX_AGE = 24 * 60 * 60 * 1000;
const MAX_SIZE = 2_000_000;

export function persistPublicPerformanceQueries(client: QueryClient) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved?.version === 1 && Array.isArray(saved.queries)) {
      for (const query of saved.queries) {
        if (
          !Array.isArray(query.key) ||
          query.key.length !== 2 ||
          query.key[0] !== 'performance-catalog' ||
          typeof query.key[1] !== 'string' ||
          !Number.isFinite(query.updatedAt) ||
          query.updatedAt > Date.now() ||
          Date.now() - query.updatedAt > MAX_AGE ||
          !isPerformanceCatalog(query.data) ||
          query.data.performances.some(
            (performance: PerformanceRecord) => performance.status !== 'published'
          )
        )
          continue;
        const current = client.getQueryState(query.key);
        if ((current?.dataUpdatedAt ?? 0) < query.updatedAt)
          client.setQueryData(query.key, query.data, { updatedAt: query.updatedAt });
      }
    }
  } catch {
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }

  function save() {
    try {
      const queries = client
        .getQueryCache()
        .findAll({ queryKey: ['performance-catalog'] })
        .filter(
          (query) =>
            !query.state.isInvalidated &&
            query.state.status === 'success' &&
            Date.now() - query.state.dataUpdatedAt <= MAX_AGE &&
            isPerformanceCatalog(query.state.data) &&
            query.state.data.performances.every((performance) => performance.status === 'published')
        )
        .map((query) => ({
          key: query.queryKey,
          data: query.state.data,
          updatedAt: query.state.dataUpdatedAt
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      let serialized = JSON.stringify({ version: 1, queries });
      while (serialized.length > MAX_SIZE && queries.length) {
        queries.pop();
        serialized = JSON.stringify({ version: 1, queries });
      }
      localStorage.setItem(KEY, serialized);
    } catch {}
  }

  save();
  return client.getQueryCache().subscribe((event) => {
    if (event.query.queryKey[0] !== 'performance-catalog') return;
    if (
      event.type === 'removed' ||
      (event.type === 'updated' && ['success', 'invalidate'].includes(event.action.type))
    )
      save();
  });
}
