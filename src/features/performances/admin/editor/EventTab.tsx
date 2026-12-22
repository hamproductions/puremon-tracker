import { Box, Grid, Stack } from 'styled-system/jsx';
import { formatTime } from '~/features/performances/format';
import type { PerformanceEvent } from '~/types/performance';
import { PerformancePanel } from '../PerformancePanel';
import { FORMAT_OPTIONS, ROLE_OPTIONS, type EditorDraft } from './draft';
import { EvidenceEditor } from './EvidenceEditor';
import { composeEventTime, withEventDate } from './eventTime';
import { SelectField, StringListField, TextField } from './fields';

export function EventTab({
  draft,
  onChange
}: {
  draft: EditorDraft;
  onChange: (updater: (current: EditorDraft) => EditorDraft) => void;
}) {
  const { event } = draft;

  function update<K extends keyof PerformanceEvent>(key: K, value: PerformanceEvent[K]) {
    onChange((current) => ({ ...current, event: { ...current.event, [key]: value } }));
  }

  return (
    <Stack gap="4">
      <PerformancePanel title="イベント">
        <Grid gap="4" columns={{ base: 1, sm: 2 }}>
          <Box gridColumn="1 / -1">
            <TextField
              label="イベント名"
              value={event.title}
              onChange={(title) => update('title', title)}
              primaryEditorFocus={!event.title}
            />
          </Box>
          <TextField
            label="日付"
            type="date"
            value={event.date}
            onChange={(date) => onChange((current) => withEventDate(current, date))}
          />
          <TextField
            label="会場"
            value={event.venueName}
            onChange={(venueName) => update('venueName', venueName)}
          />
          <Grid gap="2" gridColumn="1 / -1" columns={3}>
            <TextField
              label="開場"
              type="time"
              value={formatTime(event.doorsAt) ?? ''}
              onChange={(time) => update('doorsAt', composeEventTime(event.date, time))}
            />
            <TextField
              label="開演"
              type="time"
              value={formatTime(event.startsAt) ?? ''}
              onChange={(time) => {
                const startsAt = composeEventTime(event.date, time);
                update('startsAt', startsAt);
                if (event.endsAt)
                  update(
                    'endsAt',
                    composeEventTime(event.date, formatTime(event.endsAt) ?? '', startsAt)
                  );
              }}
            />
            <TextField
              label="終演"
              type="time"
              value={formatTime(event.endsAt) ?? ''}
              onChange={(time) =>
                update('endsAt', composeEventTime(event.date, time, event.startsAt))
              }
            />
          </Grid>
          <SelectField
            label="公演形式"
            value={event.format}
            onChange={(format) => update('format', format)}
            options={FORMAT_OPTIONS}
          />
          <SelectField
            label="主催区分"
            value={event.organizerRole}
            onChange={(organizerRole) => update('organizerRole', organizerRole)}
            options={ROLE_OPTIONS}
          />
          <SelectField
            label="アクセス形式"
            value={event.access}
            onChange={(access) => update('access', access)}
            options={[
              { value: 'in_person', label: '現地' },
              { value: 'stream', label: '配信' },
              { value: 'hybrid', label: '現地・配信' },
              { value: 'unknown', label: '不明' }
            ]}
          />
          <SelectField
            label="イベント状態"
            value={event.status}
            onChange={(status) => update('status', status)}
            options={[
              { value: 'scheduled', label: '予定' },
              { value: 'completed', label: '終了' },
              { value: 'cancelled', label: '中止' },
              { value: 'postponed', label: '延期' }
            ]}
          />
          <TextField
            label="Eventernote URL"
            type="url"
            value={event.eventernoteUrl ?? ''}
            onChange={(eventernoteUrl) => update('eventernoteUrl', eventernoteUrl || undefined)}
            placeholder="https://www.eventernote.com/events/..."
          />
          <TextField
            label="公式イベントURL"
            type="url"
            value={event.officialUrl ?? ''}
            onChange={(officialUrl) => update('officialUrl', officialUrl || undefined)}
            placeholder="https://stand-up-project.jp/..."
          />
          <TextField
            label="地域"
            value={event.region}
            onChange={(region) => update('region', region)}
          />
          <StringListField
            label="イベントタグ"
            values={event.occasions}
            onChange={(occasions) => update('occasions', occasions)}
            placeholder="誕生日・周年・定期公演など"
          />
        </Grid>
      </PerformancePanel>
      <PerformancePanel title="イベント情報の根拠">
        <EvidenceEditor
          label="出典"
          evidence={event.evidence}
          sources={draft.sources}
          onChange={(evidence) => update('evidence', evidence)}
        />
      </PerformancePanel>
    </Stack>
  );
}
