import type { PerformanceCatalog } from '~/types/performance';
import { performanceRouteId } from './urls';

export type PerformanceDatasetScope = 'all' | `song:${string}` | `performance:${string}`;

export function performanceDatasetScope(
  pathname: string,
  routeId?: string
): PerformanceDatasetScope {
  if (!routeId) return 'all';
  const id = performanceRouteId(routeId);
  return /(?:^|\/)songs(?:\/|$)/.test(pathname) ? `song:${id}` : `performance:${id}`;
}

export function projectPerformanceCatalog(
  catalog: PerformanceCatalog,
  scope: PerformanceDatasetScope
): PerformanceCatalog {
  if (scope === 'all') return catalog;
  const songScope = scope.startsWith('song:');
  const id = scope.slice(scope.indexOf(':') + 1);
  const performances = catalog.performances.filter((performance) =>
    songScope ? performance.entries.some((entry) => entry.songId === id) : performance.id === id
  );
  const eventIds = new Set(performances.map((performance) => performance.eventId));
  const events = catalog.events.filter((event) => eventIds.has(event.id));
  const songIds = songScope
    ? new Set([id])
    : new Set(
        performances.flatMap((performance) => performance.entries.map((entry) => entry.songId))
      );
  const songs = catalog.songs.filter((song) => songIds.has(song.id));
  const artistIds = new Set(
    performances.flatMap((performance) => performance.entries.flatMap((entry) => entry.artistIds))
  );
  const artists = catalog.artists.filter((artist) => artistIds.has(artist.id));
  const sourceIds = new Set([
    ...performances.flatMap((performance) => [
      ...performance.sourceIds,
      ...(performance.sourceSlots ?? []).map((slot) => slot.sourceId),
      ...(performance.evidence ?? []).map((evidence) => evidence.sourceId),
      ...performance.entries.flatMap((entry) =>
        entry.evidence.map((evidence) => evidence.sourceId)
      ),
      ...performance.participation.flatMap((member) =>
        member.evidence.map((evidence) => evidence.sourceId)
      )
    ]),
    ...events.flatMap((event) => event.evidence.map((evidence) => evidence.sourceId)),
    ...songs.flatMap((song) => (song.releaseEvidence ?? []).map((evidence) => evidence.sourceId))
  ]);
  const sources = catalog.sources.filter((source) => sourceIds.has(source.id));
  const memberIds = new Set([
    ...performances.flatMap((performance) => [
      ...(performance.costumes ?? []).flatMap((assignment) => assignment.memberIds),
      ...performance.entries.flatMap((entry) =>
        (entry.costumes ?? []).flatMap((assignment) => assignment.memberIds)
      ),
      ...performance.entries.flatMap((entry) => entry.memberIds),
      ...performance.participation.map((member) => member.memberId)
    ]),
    ...artists.flatMap((artist) => artist.memberIds),
    ...sources.map((source) => source.authorMemberId)
  ]);
  return {
    ...catalog,
    performances,
    events,
    songs,
    artists,
    sources,
    members: catalog.members.filter((member) => memberIds.has(member.id))
  };
}
