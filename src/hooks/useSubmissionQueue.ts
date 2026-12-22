import { useCallback, useEffect, useState } from 'react';
import { submissionsStore, useStore } from '~/data/store';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { getSupabase } from '~/lib/supabase';
import type { Submission, SubmissionStatus } from '~/types';

interface RemoteRow {
  id: string;
  bromide_id: string;
  image_url: string;
  status: SubmissionStatus;
  note: string | null;
  submitted_by: string;
  submitted_handle: string | null;
  created_at: string;
}

function fromRemote(row: RemoteRow): Submission {
  return {
    id: row.id,
    bromideId: row.bromide_id,
    imageUrl: row.image_url,
    status: row.status,
    note: row.note ?? undefined,
    submittedBy: row.submitted_by,
    submittedHandle: row.submitted_handle ?? undefined,
    createdAt: row.created_at
  };
}

function mergeById(local: Submission[], remote: Submission[]): Submission[] {
  return [
    ...new Map([...remote, ...local].map((submission) => [submission.id, submission])).values()
  ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function useSubmissionQueue() {
  const local = useStore(submissionsStore);
  const [remote, setRemote] = useState<Submission[]>([]);
  const [error, setError] = useState(false);

  const refetch = useCallback(async () => {
    const sb = getSupabase();
    if (!sb || hasE2EProfile()) return;
    const { data, error: failure } = await sb
      .from('submissions')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    setError(Boolean(failure));
    if (data) setRemote((data as RemoteRow[]).map(fromRemote));
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  async function setStatus(submission: Submission, status: SubmissionStatus): Promise<boolean> {
    const sb = getSupabase();
    if (sb && !hasE2EProfile()) {
      const { data, error: failure } = await sb
        .from('submissions')
        .update({ status })
        .eq('id', submission.id)
        .eq('status', 'pending')
        .select('id');
      if (failure) throw failure;
      if (!data || data.length === 0) {
        setRemote((previous) => previous.filter((item) => item.id !== submission.id));
        return false;
      }
    }
    submissionsStore.update((previous) =>
      previous.some((item) => item.id === submission.id)
        ? previous.map((item) => (item.id === submission.id ? { ...item, status } : item))
        : [{ ...submission, status }, ...previous]
    );
    setRemote((previous) => previous.filter((item) => item.id !== submission.id));
    return true;
  }

  const merged = mergeById(local, remote);
  return {
    pending: merged.filter((submission) => submission.status === 'pending'),
    processed: merged.filter((submission) => submission.status !== 'pending').slice(0, 12),
    error,
    refetch,
    setStatus
  };
}

export type SubmissionQueue = ReturnType<typeof useSubmissionQueue>;
