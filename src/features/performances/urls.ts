import type { PerformanceEvent, PerformanceRecord, PerformanceSong } from '~/types/performance';

function slug(value: string) {
  const normalized = value
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  let result = '';
  for (const character of normalized) {
    if (encodeURIComponent(result + character).length > 160) break;
    result += character;
  }
  return result.replace(/-+$/g, '');
}

export function songPath(song: Pick<PerformanceSong, 'id' | 'title'>) {
  return `/songs/${slug(song.title) || 'song'}--${song.id}`;
}

export function performancePath(
  performance: Pick<PerformanceRecord, 'id' | 'label'>,
  event: Pick<PerformanceEvent, 'date' | 'title'>
) {
  const title = slug([event.title, performance.label].filter(Boolean).join(' '));
  return `/performances/${event.date}-${title || 'live'}--${performance.id}`;
}

export function performanceRouteId(value: string) {
  return (
    value
      .match(/(?:^|--)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1]
      ?.toLowerCase() ?? value
  );
}
