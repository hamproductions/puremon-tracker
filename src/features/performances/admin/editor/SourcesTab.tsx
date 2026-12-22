import { Stack } from 'styled-system/jsx';
import type { PerformanceCatalog } from '~/types/performance';
import { SOURCE_KIND_LABELS } from '../draftChangeLabels';
import { EntityPicker } from '../EntityPicker';
import { PerformancePanel } from '../PerformancePanel';
import type { EditorDraft } from './draft';
import { SourceLibrary } from './SourceLibrary';
import { OriginalEvidence } from './SourceReference';

export function SourcesTab({
  catalog,
  draft,
  relevantSourceIds,
  onChange
}: {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  relevantSourceIds: string[];
  onChange: (updater: (current: EditorDraft) => EditorDraft) => void;
}) {
  function setSourceIds(update: (sourceIds: string[]) => string[]) {
    onChange((current) => ({
      ...current,
      performance: { ...current.performance, sourceIds: update(current.performance.sourceIds) }
    }));
  }

  return (
    <Stack gap="4">
      <PerformancePanel title="この公演の出典">
        <EntityPicker
          label="出典"
          options={draft.sources.map((source) => ({
            id: source.id,
            label: source.title || source.url,
            detail: SOURCE_KIND_LABELS[source.kind]
          }))}
          values={draft.performance.sourceIds}
          onChange={(sourceIds) => setSourceIds(() => sourceIds)}
          multiple
          placeholder="投稿・公式・Eventernoteを検索"
        />
        <OriginalEvidence draft={draft} />
      </PerformancePanel>
      <PerformancePanel
        title="出典ライブラリ"
        description="本人投稿、公式情報、EventernoteのURLを追加・編集します。"
      >
        <SourceLibrary
          sources={draft.sources}
          catalog={catalog}
          relevantSourceIds={relevantSourceIds}
          onAttachSource={(sourceId) =>
            setSourceIds((sourceIds) => [...new Set([...sourceIds, sourceId])])
          }
          onChange={(sources) => onChange((current) => ({ ...current, sources }))}
        />
      </PerformancePanel>
    </Stack>
  );
}
