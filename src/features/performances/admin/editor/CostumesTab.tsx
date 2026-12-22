import type { PerformanceCatalog, PerformanceCostume } from '~/types/performance';
import { CostumeEditor } from '../CostumeEditor';
import { PerformancePanel } from '../PerformancePanel';
import { CostumeManualReview } from './CostumeManualReview';
import {
  costumeConfirmationBasis,
  manuallyReviewedCostume,
  withCostumeEvidence
} from './costumeReview';
import type { EditorDraft } from './draft';
import { EvidenceEditor } from './EvidenceEditor';
import type { UpdatePerformance } from './SlotTab';

export function CostumesTab({
  catalog,
  draft,
  onChange,
  onUpdate,
  onCostumesChange
}: {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  onChange: (updater: (current: EditorDraft) => EditorDraft) => void;
  onUpdate: UpdatePerformance;
  onCostumesChange: (costumes: PerformanceCostume[]) => void;
}) {
  const { performance } = draft;
  return (
    <PerformancePanel
      title="公演全体の衣装"
      description="曲ごとに指定した衣装がある曲では、曲の指定を優先します。"
    >
      <CostumeEditor
        assignments={performance.costumes ?? []}
        costumes={draft.costumes}
        members={catalog.members}
        onAssignmentsChange={(costumes, nextCostumes) =>
          onChange((current) => ({
            ...current,
            performance: {
              ...current.performance,
              costumes,
              costumeReview: manuallyReviewedCostume(
                current.performance.costumeReview,
                costumeConfirmationBasis(
                  costumes,
                  { ...current, costumes: nextCostumes },
                  catalog,
                  '公演全体'
                )
              )
            }
          }))
        }
        onCostumesChange={onCostumesChange}
      />
      <EvidenceEditor
        label="衣装の根拠"
        evidence={(performance.evidence ?? []).filter(
          (evidence) => evidence.fieldPath === 'costumes'
        )}
        sources={draft.sources}
        onChange={(evidence) =>
          onUpdate('evidence', withCostumeEvidence(performance.evidence, evidence))
        }
      />
      <CostumeManualReview
        review={performance.costumeReview}
        confirmationBasis={costumeConfirmationBasis(
          performance.costumes ?? [],
          draft,
          catalog,
          '公演全体'
        )}
        onChange={(costumeReview) => onUpdate('costumeReview', costumeReview)}
      />
    </PerformancePanel>
  );
}
