import { expect, test } from 'bun:test';
import { ignoredSearchKeys } from './searchState';

const ignored = (path: string) => ignoredSearchKeys(new URL(path, 'https://example.com'));

test('lists are rendered per filter, without unknown parameters', () => {
  expect(ignored('/performances?month=2026-12&utm_source=x')).toEqual(['utm_source']);
  expect(ignored('/songs?role=host')).toEqual([]);
  expect(ignored('/stats?month=2026-12')).toEqual([]);
});

test('a song or setlist is one page whatever the link carries', () => {
  expect(ignored('/songs/title--id?month=2026-12&from=performances&entry=1')).toEqual([
    'month',
    'from',
    'entry'
  ]);
  expect(ignored('/performances/id/?q=a&q=b')).toEqual(['q']);
  expect(ignored('/songs/title--id')).toEqual([]);
});
