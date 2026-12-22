import { Grid, Stack } from 'styled-system/jsx';
import { formatTime } from '~/features/performances/format';
import type { PerformanceRecord } from '~/types/performance';
import { PerformancePanel } from '../PerformancePanel';
import type { EditorDraft } from './draft';
import { EvidenceEditor } from './EvidenceEditor';
import { composeEventTime } from './eventTime';
import { SelectField, TextAreaField, TextField } from './fields';
import { joinNotes, splitNotes } from './reviewNotes';

export type UpdatePerformance = <K extends keyof PerformanceRecord>(
  key: K,
  value: PerformanceRecord[K]
) => void;

export function SlotTab({ draft, onUpdate }: { draft: EditorDraft; onUpdate: UpdatePerformance }) {
  const { event, performance } = draft;
  const notes = splitNotes(performance.notes);

  return (
    <Stack gap="4">
      <PerformancePanel title="公演枠">
        <Grid gap="4" columns={{ base: 1, sm: 2 }}>
          <TextField
            label="公演枠名"
            value={performance.label}
            onChange={(label) => onUpdate('label', label)}
            placeholder="昼公演 / メインステージ"
          />
          <TextField
            label="出演会場（イベントと異なる場合）"
            value={performance.stageVenueName ?? ''}
            onChange={(stageVenueName) =>
              onUpdate('stageVenueName', stageVenueName.trim() || undefined)
            }
            placeholder={event.venueName}
          />
          <TextField
            label="出演開始"
            type="time"
            value={formatTime(performance.scheduledStart) ?? ''}
            onChange={(time) => {
              const start = composeEventTime(event.date, time, event.startsAt);
              onUpdate('scheduledStart', start);
              if (performance.scheduledEnd)
                onUpdate(
                  'scheduledEnd',
                  composeEventTime(
                    event.date,
                    formatTime(performance.scheduledEnd) ?? '',
                    start ?? event.startsAt
                  )
                );
            }}
          />
          <TextField
            label="出演終了"
            type="time"
            value={formatTime(performance.scheduledEnd) ?? ''}
            onChange={(time) =>
              onUpdate(
                'scheduledEnd',
                composeEventTime(event.date, time, performance.scheduledStart ?? event.startsAt)
              )
            }
          />
          <TextField
            label="出演時間（分）"
            type="number"
            min="0"
            step="0.1"
            value={performance.durationMinutes == null ? '' : String(performance.durationMinutes)}
            onChange={(value) =>
              onUpdate('durationMinutes', value === '' ? undefined : Number(value))
            }
            placeholder="不明"
          />
          <SelectField
            label="出演時間の区分"
            value={performance.durationBasis}
            onChange={(durationBasis) => onUpdate('durationBasis', durationBasis)}
            options={[
              { value: 'unknown', label: '不明' },
              { value: 'scheduled', label: '予定枠' },
              { value: 'actual', label: '実績（出典記載）' }
            ]}
          />
        </Grid>
        <TextAreaField
          label="公演メモ"
          help="公開データに含まれます。"
          value={notes.publicNotes}
          onChange={(value) => onUpdate('notes', joinNotes(notes.automatic, value))}
          rows={3}
          placeholder="出典に基づく短い補足"
        />
      </PerformancePanel>
      <PerformancePanel title="公演枠情報の根拠">
        <EvidenceEditor
          label="出典"
          evidence={performance.evidence ?? []}
          sources={draft.sources}
          onChange={(evidence) => onUpdate('evidence', evidence)}
        />
      </PerformancePanel>
    </Stack>
  );
}
