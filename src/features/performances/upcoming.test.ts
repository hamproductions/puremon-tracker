import { expect, test } from 'bun:test';
import {
  awaitingSetlist,
  setlistPostsUrl,
  type UpcomingPerformance
} from './useUpcomingPerformances';

test('only lives of the last seven days wait for their setlist, newest first', () => {
  const lives = ['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27', '2026-12-29'].map(
    (date) => ({ id: date, date, title: 'ライブ' }) as UpcomingPerformance
  );
  const cheki = {
    id: 'cheki',
    date: '2026-12-25',
    title: '和モードチェキ会'
  } as UpcomingPerformance;
  const mini = {
    id: 'mini',
    date: '2026-12-24',
    title: 'ミニライブ＆特典会'
  } as UpcomingPerformance;
  expect(awaitingSetlist([...lives, cheki, mini], '2026-12-27').map(({ id }) => id)).toEqual([
    '2026-12-26',
    'mini',
    '2026-12-20'
  ]);
});

test('the search for setlist posts covers the day of the live and the next day', () => {
  const url = new URL(setlistPostsUrl('2026-12-31'));
  expect(url.origin + url.pathname).toBe('https://x.com/search');
  expect(url.searchParams.get('q')).toBe('#ピュアモンセトリ since:2026-12-31 until:2027-01-02');
});
