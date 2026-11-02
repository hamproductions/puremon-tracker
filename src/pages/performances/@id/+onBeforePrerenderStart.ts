import { readPerformanceSnapshotForPrerender } from '~/features/performances/prerender';
import { performancePath } from '~/features/performances/urls';

export async function onBeforePrerenderStart() {
  const catalog = await readPerformanceSnapshotForPrerender();
  if (!catalog) return [];
  return catalog.performances
    .filter((performance) => performance.status === 'published')
    .flatMap((performance) => {
      const event = catalog.events.find((candidate) => candidate.id === performance.eventId);
      return [
        ...(event ? [{ url: performancePath(performance, event) }] : []),
        { url: `/performances/${encodeURIComponent(performance.id)}` }
      ];
    });
}
