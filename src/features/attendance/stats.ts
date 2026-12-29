import { getEvent, getPublishedPerformances } from '~/features/performances/format';
import { getPerformanceRecency, type SongRecency } from '~/features/performances/recency';
import {
  isComing,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import type {
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceRecord,
  PerformanceSong
} from '~/types/performance';

export interface AttendedPerformance {
  performance: PerformanceRecord;
  event: PerformanceEvent;
}

export interface HeardSong {
  song: PerformanceSong;
  count: number;
}

export interface AttendanceStats {
  history: AttendedPerformance[];
  heard: HeardSong[];
  unheard: SongRecency[];
  repertoireTotal: number;
  songsPlayed: number;
}

export function countHeardSongs(performances: PerformanceRecord[]) {
  const counts = new Map<string, number>();
  for (const performance of performances) {
    const ids = new Set(
      performance.entries.flatMap((entry) =>
        entry.kind === 'song' && entry.songId ? [entry.songId] : []
      )
    );
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function getAttendanceStats(
  catalog: PerformanceCatalog,
  attended: ReadonlySet<string>,
  today: string
): AttendanceStats {
  const published = getPublishedPerformances(catalog);
  const attendedPerformances = published.filter((performance) => attended.has(performance.id));
  const counts = countHeardSongs(attendedPerformances);
  const originals = getPerformanceRecency(catalog, published, today).songs.filter(
    ({ coverStatus }) => coverStatus === 'original'
  );
  return {
    history: attendedPerformances.flatMap((performance) => {
      const event = getEvent(catalog, performance.eventId);
      return event ? [{ performance, event }] : [];
    }),
    heard: originals
      .flatMap(({ song }) => {
        const count = counts.get(song.id);
        return count ? [{ song, count }] : [];
      })
      .sort((a, b) => b.count - a.count || a.song.title.localeCompare(b.song.title, 'ja')),
    unheard: originals
      .filter(({ song }) => !counts.has(song.id))
      .sort((a, b) => b.performanceCount - a.performanceCount),
    repertoireTotal: originals.length,
    songsPlayed: attendedPerformances.reduce(
      (total, performance) =>
        total + performance.entries.filter((entry) => entry.kind === 'song').length,
      0
    )
  };
}

/**
 * Marks on dates without a setlist here. They are counted apart. Lives that still wait for their setlist and coming
 * dates count nowhere yet.
 */
export function countOtherAttendance(
  attended: ReadonlySet<string>,
  published: Pick<PerformanceRecord, 'id'>[],
  dates: UpcomingPerformance[],
  today: string
) {
  const elsewhere = new Set([
    ...published.map(({ id }) => id),
    ...dates.filter((item) => item.waiting || isComing(item, today)).map(({ id }) => id)
  ]);
  return [...attended].filter((id) => !elsewhere.has(id)).length;
}

export function attendanceShareText(stats: AttendanceStats) {
  const top = stats.heard[0];
  return [
    'ピュアリーモンスター参戦記録',
    `参戦 ${stats.history.length}公演`,
    `聴いたオリジナル曲 ${stats.heard.length}/${stats.repertoireTotal}曲`,
    ...(top ? [`いちばん聴いたオリジナル曲 ${top.song.title}（${top.count}公演）`] : []),
    '#ピュアリーモンスター'
  ].join('\n');
}
