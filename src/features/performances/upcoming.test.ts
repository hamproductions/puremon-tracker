import { expect, test } from 'bun:test';
import {
  awaitingSetlist,
  recentOtherEvents,
  setlistPostsUrl,
  type UpcomingPerformance
} from './useUpcomingPerformances';

const item = (id: string, date: string, more: Partial<UpcomingPerformance> = {}) =>
  ({ id, date, kind: 'live', waiting: true, startTime: null, ...more }) as UpcomingPerformance;
const lives = ['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27', '2026-12-29'].map((date) =>
  item(date, date)
);
const cheki = item('cheki', '2026-12-25', { kind: 'cheki', waiting: false });
const release = item('release', '2026-12-24', { kind: 'release' });

test('only lives of the last seven days wait for their setlist, newest first', () => {
  const dates = [...lives, cheki, release, item('old', '2026-12-26', { waiting: false })];
  expect(awaitingSetlist(dates, '2026-12-27').map(({ id }) => id)).toEqual([
    '2026-12-26',
    'release',
    '2026-12-20'
  ]);
});

test('what was on besides the lives leaves out broadcasts and coming dates', () => {
  const talk = item('talk', '2026-12-26', { kind: 'talk', waiting: false });
  const radio = item('radio', '2026-12-26', { kind: 'media', waiting: false });
  const run = item('run', '2026-12-26', { kind: 'stage', waiting: false, endDate: '2026-12-28' });
  expect(
    recentOtherEvents([...lives, cheki, talk, radio, run], '2026-12-27').map(({ id }) => id)
  ).toEqual(['talk', 'cheki']);
});

test('the search for setlist posts covers the day of the live and the next day', () => {
  const url = new URL(setlistPostsUrl('2026-12-31'));
  expect(url.origin + url.pathname).toBe('https://x.com/search');
  expect(url.searchParams.get('q')).toBe('#ピュアモンセトリ since:2026-12-31 until:2027-01-02');
});
