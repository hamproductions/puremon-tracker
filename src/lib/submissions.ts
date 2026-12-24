import { api } from '~/lib/api';
import { submissionsStore } from '~/data/store';
import { hasE2EProfile } from '~/lib/e2eAuth';
import type { Profile, Submission } from '~/types';

interface CreateImageSubmissionInput {
  bromideId: string;
  imageUrl: string;
  profile?: Profile | null;
  note?: string;
  now?: string;
  id?: string;
}

export function createImageSubmission({
  bromideId,
  imageUrl,
  profile,
  note,
  now,
  id
}: CreateImageSubmissionInput): Submission {
  if (!profile) throw new Error('login required');
  return {
    id: id ?? newSubmissionId(),
    bromideId,
    imageUrl,
    status: 'pending',
    note: note?.trim() || undefined,
    submittedBy: profile.id,
    submittedHandle: profile.handle,
    createdAt: now ?? new Date().toISOString()
  };
}

export function saveImageSubmission(submission: Submission): Promise<void> {
  return saveImageSubmissions([submission]);
}

export async function saveImageSubmissions(submissions: Submission[]): Promise<void> {
  if (!submissions.length) return;
  if (hasE2EProfile()) {
    submissionsStore.update((current) => [
      ...submissions,
      ...current.filter((item) => !submissions.some((next) => next.id === item.id))
    ]);
    return;
  }
  await api('/submissions', {
    method: 'POST',
    body: submissions.map((submission) => ({
      id: submission.id,
      bromide_id: submission.bromideId,
      image_url: submission.imageUrl,
      note: submission.note ?? null,
      created_at: submission.createdAt
    }))
  });
}

function newSubmissionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
