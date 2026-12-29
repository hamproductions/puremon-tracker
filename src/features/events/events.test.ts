import { expect, test } from 'bun:test';
import { mergeEvents, splitByDay, type GroupEvent } from './events';
import { linkedScope } from './useEventScope';

const event = (id: string, date: string, more: Partial<GroupEvent> = {}): GroupEvent => ({
  id,
  date,
  kind: 'talk',
  startTime: '',
  title: id,
  venueName: '',
  status: 'scheduled',
  ...more
});

test('coming dates start with the next one, past ones with the latest', () => {
  const events = mergeEvents(
    [event('old', '2026-12-01'), event('next', '2026-12-31', { startTime: '11:00' })],
    [event('early', '2026-12-31', { startTime: '9:30' }), event('old', '2026-12-02')],
    [event('run', '2026-12-28', { endDate: '2027-01-03' }), event('older', '2026-11-01')]
  );
  const { coming, past } = splitByDay(events, '2026-12-30');
  expect(coming.map(({ id }) => id)).toEqual(['run', 'early', 'next']);
  expect(past.map(({ id, date }) => [id, date])).toEqual([
    ['old', '2026-12-02'],
    ['older', '2026-11-01']
  ]);
});

test('a link to a live is never opened in the list of the other events', () => {
  expect(linkedScope('#performance-1', 'other')).toBe('all');
  expect(linkedScope('#archive-2026-10', 'live')).toBe('live');
  expect(linkedScope('#other', 'all')).toBe('other');
  expect(linkedScope('', 'other')).toBe('other');
});
