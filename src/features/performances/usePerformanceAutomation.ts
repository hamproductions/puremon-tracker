import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToaster } from '~/context/ToasterContext';
import {
  fetchPerformanceAutomationStatus,
  requestPerformanceUpdate,
  updatePerformanceAutomationJob
} from './api';
import { PERFORMANCE_ADMIN_QUERY_KEY } from './usePerformanceCatalog';

const AUTOMATION_QUERY_KEY = ['performance-automation-status'] as const;
const REQUEST_TIMEOUT = 5 * 60_000;

interface UpdateRequest {
  previousRunAt: string | null;
  requestedAt: number;
}

export function usePerformanceAutomation() {
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const [request, setRequest] = useState<UpdateRequest | null>(null);
  const settled = useRef<UpdateRequest | null>(null);
  const query = useQuery({
    queryKey: AUTOMATION_QUERY_KEY,
    queryFn: fetchPerformanceAutomationStatus,
    refetchInterval: request ? 4000 : 60_000
  });
  const status = query.data;

  useEffect(() => {
    if (!request || !status || settled.current === request) return;
    if (status.running || status.lastRunAt === request.previousRunAt) {
      if (Date.now() - request.requestedAt < REQUEST_TIMEOUT) return;
      settled.current = request;
      setRequest(null);
      toast({ title: '更新の完了を確認できませんでした', type: 'error' });
      return;
    }
    settled.current = request;
    setRequest(null);
    void queryClient.invalidateQueries({ queryKey: PERFORMANCE_ADMIN_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: ['performance-ingest-inbox'] });
    toast(
      status.lastError
        ? { title: '更新に失敗しました', type: 'error' }
        : { title: '更新が終わりました', type: 'success' }
    );
  }, [query.dataUpdatedAt, request, status, queryClient, toast]);

  async function start(eventIds?: string[]) {
    const next = { previousRunAt: status?.lastRunAt ?? null, requestedAt: Date.now() };
    setRequest(next);
    try {
      await requestPerformanceUpdate(eventIds);
    } catch {
      setRequest(null);
      toast({ title: '更新を開始できませんでした', type: 'error' });
    }
  }

  async function updateJob(eventId: string, action: 'retry' | 'dismiss') {
    try {
      await updatePerformanceAutomationJob(eventId, action);
      await query.refetch();
      return true;
    } catch {
      toast({ title: '変更できませんでした', type: 'error' });
      return false;
    }
  }

  return {
    query,
    status,
    updating: Boolean(request) || Boolean(status?.running),
    runNow: () => start(),
    retry: async (eventId: string) => {
      if (await updateJob(eventId, 'retry')) await start([eventId]);
    },
    dismiss: (eventId: string) => updateJob(eventId, 'dismiss'),
    resume: (eventId: string) => updateJob(eventId, 'retry')
  };
}

export type PerformanceAutomation = ReturnType<typeof usePerformanceAutomation>;
