import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePageContext } from 'vike-react/usePageContext';
import {
  fetchPerformanceAdminCatalog,
  fetchPerformanceCatalog,
  fetchPerformanceInbox,
  fetchPerformanceRevisions,
  publishPerformanceRevision,
  restorePerformanceRevision,
  savePerformanceDraft,
  unpublishPerformance
} from './api';
import type { PerformanceCatalog, PerformanceDraftPayload } from '~/types/performance';
import {
  performanceDatasetScope,
  projectPerformanceCatalog,
  type PerformanceDatasetScope
} from './catalogScope';

export const PERFORMANCE_CATALOG_QUERY_KEY = ['performance-catalog'] as const;
export const PERFORMANCE_ADMIN_QUERY_KEY = ['performance-admin-catalog'] as const;

export function usePerformanceCatalog() {
  const pageContext = usePageContext();
  const initial = pageContext.data as
    | {
        performanceCatalog?: PerformanceCatalog;
        performanceCatalogFetchedAt?: number;
        datasetScope?: PerformanceDatasetScope;
      }
    | undefined;
  const scope =
    initial?.datasetScope ??
    performanceDatasetScope(pageContext.urlPathname, pageContext.routeParams.id);
  return useQuery({
    queryKey: [...PERFORMANCE_CATALOG_QUERY_KEY, scope],
    queryFn: async () => projectPerformanceCatalog(await fetchPerformanceCatalog(), scope),
    initialData: initial?.performanceCatalog,
    initialDataUpdatedAt: initial?.performanceCatalogFetchedAt
  });
}

export function usePerformanceAdminCatalog(enabled: boolean) {
  return useQuery({
    queryKey: PERFORMANCE_ADMIN_QUERY_KEY,
    queryFn: fetchPerformanceAdminCatalog,
    enabled
  });
}

export function usePerformanceInbox() {
  return useQuery({ queryKey: ['performance-ingest-inbox'], queryFn: fetchPerformanceInbox });
}

export function usePerformanceRevisions(performanceId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['performance-revisions', performanceId],
    queryFn: () => fetchPerformanceRevisions(performanceId as string),
    enabled: Boolean(performanceId) && enabled
  });
}

export function usePerformanceAdminActions() {
  const queryClient = useQueryClient();

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: PERFORMANCE_ADMIN_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: PERFORMANCE_CATALOG_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: ['performance-ingest-inbox'] }),
      queryClient.invalidateQueries({ queryKey: ['performance-revisions'] })
    ]);
  }

  return {
    save: async (payload: PerformanceDraftPayload, expectedRevision: string | null) => {
      const savedPerformance = await savePerformanceDraft(payload, expectedRevision);
      await refresh();
      return savedPerformance;
    },
    publish: async (revisionId: string) => {
      await publishPerformanceRevision(revisionId);
      await refresh();
    },
    unpublish: async (performanceId: string) => {
      await unpublishPerformance(performanceId);
      await refresh();
    },
    restore: async (revisionId: string) => {
      await restorePerformanceRevision(revisionId);
      await refresh();
    }
  };
}
