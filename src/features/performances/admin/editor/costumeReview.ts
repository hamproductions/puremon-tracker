import type {
  PerformanceCatalog,
  PerformanceCostumeAssignment,
  PerformanceCostumeReview,
  PerformanceEvidence,
  PerformanceSource
} from '~/types/performance';
import type { EditorDraft } from './draft';

export function withCostumeEvidence(
  evidence: PerformanceEvidence[] | undefined,
  costumes: PerformanceEvidence[]
) {
  return [
    ...(evidence ?? []).filter((item) => item.fieldPath !== 'costumes'),
    ...costumes.map((item) => ({ ...item, fieldPath: 'costumes' }))
  ];
}

function hasValidCostumeEvidence(evidence: PerformanceEvidence[], sources: PerformanceSource[]) {
  return evidence.some(
    (item) =>
      item.fieldPath === 'costumes' &&
      (Boolean(item.quote?.trim()) || item.mediaIndex != null) &&
      sources.some((source) => source.id === item.sourceId)
  );
}

function hasValidCostumeReview(review?: PerformanceCostumeReview) {
  return review?.reviewed === true && review.basis.trim().length > 0;
}

export function hasCostumeSupport(
  evidence: PerformanceEvidence[],
  sources: PerformanceSource[],
  review?: PerformanceCostumeReview
) {
  return hasValidCostumeEvidence(evidence, sources) || hasValidCostumeReview(review);
}

export function costumeConfirmationBasis(
  assignments: PerformanceCostumeAssignment[],
  draft: EditorDraft,
  catalog: PerformanceCatalog,
  scope: string
) {
  const selected = assignments.map((assignment) => {
    const costume = draft.costumes.find((item) => item.id === assignment.costumeId);
    const members = assignment.memberIds.length
      ? assignment.memberIds
          .map(
            (id) => catalog.members.find((member) => member.id === id)?.name ?? '対象メンバー不明'
          )
          .join('・')
      : '共通';
    return `${costume?.name ?? '衣装名不明'}（${members}）`;
  });
  return `管理画面で衣装設定を手動確認（${scope}）: ${selected.join('、') || '衣装未設定'}`;
}

export function costumeReviewNotes(review?: PerformanceCostumeReview) {
  return (review?.basis ?? '')
    .split('\n')
    .filter((line) => !line.startsWith('管理画面で衣装設定を手動確認（'))
    .join('\n')
    .trim();
}

export function manuallyReviewedCostume(
  review: PerformanceCostumeReview | undefined,
  confirmationBasis: string
): PerformanceCostumeReview {
  return {
    reviewed: true,
    basis: [costumeReviewNotes(review), confirmationBasis].filter(Boolean).join('\n')
  };
}
