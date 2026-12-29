import { describe, expect, test } from 'bun:test';
import type { PerformanceCatalog } from '~/types/performance';
import type { UpcomingPerformance } from '~/features/performances/useUpcomingPerformances';
import { attendanceShareText, countOtherAttendance, getAttendanceStats } from './stats';

const song = (id: string, repertoire = 'original') => ({ id, title: id, aliases: [], repertoire });
const entry = (songId: string | null, position: number, coverStatus = 'original') => ({
  id: `${songId}-${position}`,
  position,
  kind: songId ? 'song' : 'mc',
  songId,
  coverStatus,
  tags: []
});
const show = (id: string, entries: unknown[], status = 'published') => ({
  id,
  eventId: `event-${id}`,
  status,
  entries
});
const catalog = {
  members: [],
  costumes: [],
  songs: [song('A'), song('B'), song('C'), song('X', 'external')],
  events: ['1', '2', '3'].map((id) => ({
    id: `event-${id}`,
    date: `2026-12-0${id}`,
    title: `Live ${id}`
  })),
  performances: [
    show('1', [entry('A', 1), entry(null, 2), entry('A', 3), entry('X', 4, 'cover')]),
    show('2', [entry('A', 1), entry('B', 2)]),
    show('3', [entry('C', 1)]),
    show('4', [entry('C', 1)], 'draft')
  ]
} as unknown as PerformanceCatalog;

describe('attendance statistics', () => {
  test('counts attended shows, not repeats, and keeps covers out of the repertoire', () => {
    const stats = getAttendanceStats(catalog, new Set(['1', '2', '4', 'missing']), '2026-12-22');
    expect(stats.history.map(({ performance }) => performance.id)).toEqual(['2', '1']);
    expect(stats.heard.map(({ song, count }) => [song.id, count])).toEqual([
      ['A', 2],
      ['B', 1]
    ]);
    expect(stats.unheard.map(({ song }) => song.id)).toEqual(['C']);
    expect(stats.repertoireTotal).toBe(3);
    expect(stats.songsPlayed).toBe(5);
    expect(attendanceShareText(stats)).toContain('聴いたオリジナル曲 2/3曲');
  });
  test('marks on dates without a setlist are counted apart and leave the lives alone', () => {
    const marks = new Set(['1', '2', 'talk', 'old-live', 'coming', 'waiting']);
    const dates = [
      { id: 'talk', date: '2026-12-20', waiting: false },
      { id: 'waiting', date: '2026-12-21', waiting: true },
      { id: 'coming', date: '2026-12-31', waiting: true }
    ] as UpcomingPerformance[];
    const published = catalog.performances.filter(({ status }) => status === 'published');
    expect(countOtherAttendance(marks, published, dates, '2026-12-22')).toBe(2);
    expect(getAttendanceStats(catalog, marks, '2026-12-22')).toEqual(
      getAttendanceStats(catalog, new Set(['1', '2']), '2026-12-22')
    );
  });
  test('no attendance leaves every original unheard', () => {
    const stats = getAttendanceStats(catalog, new Set(), '2026-12-22');
    expect(stats.heard).toEqual([]);
    expect(stats.unheard).toHaveLength(3);
  });
});
