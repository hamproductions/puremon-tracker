import { readPerformanceSnapshotForPrerender } from '~/features/performances/prerender';
import { songPath } from '~/features/performances/urls';

export async function onBeforePrerenderStart() {
  const catalog = await readPerformanceSnapshotForPrerender();
  if (!catalog) return [];
  const publishedSongs = new Set(
    catalog.performances
      .filter((performance) => performance.status === 'published')
      .flatMap((performance) =>
        performance.entries
          .map((entry) => entry.songId)
          .filter((songId): songId is string => Boolean(songId))
      )
  );
  return catalog.songs
    .filter((song) => publishedSongs.has(song.id))
    .flatMap((song) => [{ url: songPath(song) }, { url: `/songs/${encodeURIComponent(song.id)}` }]);
}
