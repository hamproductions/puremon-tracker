import type { PerformanceCatalog } from '~/types/performance';

export function isPerformanceCatalog(value: unknown): value is PerformanceCatalog {
  if (!value || typeof value !== 'object') return false;
  const catalog = value as Partial<PerformanceCatalog>;
  return (
    catalog.version === 1 &&
    Array.isArray(catalog.members) &&
    Array.isArray(catalog.songs) &&
    Array.isArray(catalog.artists) &&
    Array.isArray(catalog.events) &&
    Array.isArray(catalog.performances) &&
    Array.isArray(catalog.sources) &&
    (catalog.costumes === undefined ||
      (Array.isArray(catalog.costumes) &&
        catalog.costumes.every(
          (costume) =>
            costume &&
            typeof costume.id === 'string' &&
            typeof costume.name === 'string' &&
            costume.name.trim().length > 0
        )))
  );
}
