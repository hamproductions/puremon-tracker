import { api, isApiConfigured } from '~/lib/api';
import type {
  PerformanceAutomationStatus,
  PerformanceCatalog,
  PerformanceDraftPayload,
  PerformanceInboxPost,
  PerformanceRecord,
  PerformanceRevisionSummary
} from '~/types/performance';
import { toAppUrl } from '~/utils/url';
import { isPerformanceCatalog } from './catalogData';
import { withCostumePreview } from './costumePreview';

let costumeEditingAvailable = false;
let catalogVersion = '';

const adminRpc = <T>(name: string, args: Record<string, unknown> = {}) =>
  api<T>(`/rpc/${name}`, { method: 'POST', body: args });

async function changePublicCatalog(name: string, args: Record<string, unknown>) {
  await adminRpc(name, args);
  catalogVersion = `?v=${Date.now()}`;
}

async function fetchSnapshot(): Promise<PerformanceCatalog> {
  const response = await fetch(toAppUrl('/performances/catalog.json'), {
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`Performance catalog request failed (${response.status}).`);
  const data: unknown = await response.json();
  if (!isPerformanceCatalog(data)) throw new Error('Performance catalog has an invalid format.');
  return withCostumePreview(data);
}

export async function fetchPerformanceCatalog(): Promise<PerformanceCatalog> {
  if (!isApiConfigured) return fetchSnapshot();
  const data = await api<unknown>(`/rpc/get_performance_catalog${catalogVersion}`);
  if (!isPerformanceCatalog(data)) throw new Error('Performance catalog has an invalid format.');
  return withCostumePreview(data);
}

export async function fetchPerformanceAdminCatalog(): Promise<PerformanceCatalog> {
  const data = await adminRpc<unknown>('get_performance_admin_catalog');
  if (!isPerformanceCatalog(data)) throw new Error('Performance catalog has an invalid format.');
  costumeEditingAvailable = Array.isArray(data.costumes);
  return withCostumePreview(data);
}

export async function fetchPerformanceInbox(): Promise<PerformanceInboxPost[]> {
  const data = await adminRpc<unknown>('get_performance_ingest_inbox');
  if (!Array.isArray(data)) throw new Error('Performance inbox has an invalid format.');
  return data as PerformanceInboxPost[];
}

export async function fetchPerformanceRevisions(
  performanceId: string
): Promise<PerformanceRevisionSummary[]> {
  const revisions = await adminRpc<PerformanceRevisionSummary[] | null>(
    'list_performance_revisions',
    { p_performance_id: performanceId }
  );
  return revisions ?? [];
}

export async function savePerformanceDraft(
  payload: PerformanceDraftPayload,
  expectedRevision: string | null
): Promise<PerformanceRecord> {
  const hasCostumes =
    payload.performance.costumes !== undefined ||
    payload.performance.costumeReview !== undefined ||
    payload.performance.entries.some(
      (entry) => entry.costumes !== undefined || entry.costumeReview !== undefined
    ) ||
    Boolean(payload.costumes?.length);
  if (hasCostumes && !costumeEditingAvailable) {
    const catalog = await adminRpc<{ costumes?: unknown }>('get_performance_admin_catalog');
    if (!Array.isArray(catalog.costumes))
      throw new Error('衣装の保存にはデータベースの更新が必要です。入力内容は保持されています。');
    costumeEditingAvailable = true;
  }
  const data = await adminRpc<unknown>('save_performance_draft', {
    p_payload: payload,
    p_expected_revision: expectedRevision
  });
  if (
    !data ||
    typeof data !== 'object' ||
    (data as Partial<PerformanceRecord>).id !== payload.performance.id ||
    typeof (data as Partial<PerformanceRecord>).revisionId !== 'string'
  ) {
    throw new Error('Saved performance response has an invalid format.');
  }
  const saved = data as PerformanceRecord;
  const normalized = (value: PerformanceRecord['costumes']) =>
    value === undefined
      ? undefined
      : JSON.stringify(
          value
            .map((assignment) => ({
              costumeId: assignment.costumeId,
              memberIds: [...assignment.memberIds].sort()
            }))
            .sort((a, b) => a.costumeId.localeCompare(b.costumeId))
        );
  const normalizedReview = (value: PerformanceRecord['costumeReview']) =>
    value === undefined
      ? undefined
      : JSON.stringify({ reviewed: value.reviewed, basis: value.basis.trim() });
  if (
    normalizedReview(saved.costumeReview) !== normalizedReview(payload.performance.costumeReview) ||
    payload.performance.entries.some(
      (entry) =>
        normalizedReview(entry.costumeReview) !==
        normalizedReview(saved.entries.find((value) => value.id === entry.id)?.costumeReview)
    ) ||
    normalized(saved.costumes ?? []) !== normalized(payload.performance.costumes ?? []) ||
    payload.performance.entries.some(
      (entry) =>
        normalized(entry.costumes) !==
        normalized(saved.entries.find((value) => value.id === entry.id)?.costumes)
    )
  ) {
    throw new Error('保存された衣装が入力内容と一致しません。入力内容は保持されています。');
  }
  return saved;
}

export async function publishPerformanceRevision(revisionId: string): Promise<void> {
  await changePublicCatalog('publish_performance_revision', {
    p_revision_id: revisionId
  });
}

export async function unpublishPerformance(performanceId: string): Promise<void> {
  await changePublicCatalog('unpublish_performance', {
    p_performance_id: performanceId
  });
}

export async function restorePerformanceRevision(revisionId: string): Promise<void> {
  await changePublicCatalog('restore_performance_revision', {
    p_revision_id: revisionId
  });
}

export async function fetchPerformanceAutomationStatus(): Promise<PerformanceAutomationStatus> {
  return adminRpc<PerformanceAutomationStatus>('get_performance_automation_status');
}

export async function updatePerformanceAutomationJob(
  eventId: string,
  action: 'retry' | 'dismiss'
): Promise<void> {
  await adminRpc('update_performance_automation_job', {
    p_event_id: eventId,
    p_action: action
  });
}

export async function requestPerformanceUpdate(eventIds?: string[]): Promise<void> {
  await api('/performance-updates', { method: 'POST', body: eventIds ? { eventIds } : {} });
}
