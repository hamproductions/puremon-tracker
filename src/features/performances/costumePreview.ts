import backfill from '../../../data/performances/costume-backfill.json';
import type {
  PerformanceCatalog,
  PerformanceCostumeAssignment,
  PerformanceEvidence,
  PerformanceSource
} from '~/types/performance';

export function withCostumePreview(catalog: PerformanceCatalog): PerformanceCatalog {
  if (!import.meta.env.DEV) return catalog;
  const sources = new Map(catalog.sources.map((source) => [source.id, source]));
  const costumes = new Map(backfill.costumes.map((costume) => [costume.id, costume]));
  for (const costume of catalog.costumes ?? []) costumes.set(costume.id, costume);
  const assignments = new Map(
    backfill.performances.map((performance) => [performance.id, performance])
  );
  const performances = catalog.performances.map((performance) => {
    const seed = assignments.get(performance.id);
    if (!seed || performance.costumes !== undefined) return performance;
    for (const id of seed.sourceIds) {
      const source = backfill.sources.find((source) => source.id === id);
      if (source && !sources.has(id)) sources.set(id, source as PerformanceSource);
    }
    return {
      ...performance,
      costumes: seed.costumes as PerformanceCostumeAssignment[],
      evidence: [...(performance.evidence ?? []), ...(seed.evidence as PerformanceEvidence[])],
      sourceIds: [...new Set([...performance.sourceIds, ...seed.sourceIds])]
    };
  });
  return {
    ...catalog,
    costumes: [...costumes.values()],
    performances,
    sources: [...sources.values()]
  };
}
