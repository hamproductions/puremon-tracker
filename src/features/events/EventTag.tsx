import { PerformanceTag } from '~/features/performances/components';
import { kindLabel, type EventKind, type EventStatus } from './events';

const TONES = {
  live: 'eventLive',
  release: 'eventRelease',
  birthday: 'eventBirthday',
  media: 'neutral'
} as const;

export function EventTag({ kind, status }: { kind: EventKind; status?: EventStatus }) {
  return (
    <>
      {status === 'cancelled' ? <PerformanceTag kind="eventBirthday">中止</PerformanceTag> : null}
      {status === 'postponed' ? <PerformanceTag kind="eventBirthday">延期</PerformanceTag> : null}
      <PerformanceTag kind={TONES[kind as keyof typeof TONES] ?? 'eventGuest'}>
        {kindLabel(kind)}
      </PerformanceTag>
    </>
  );
}
