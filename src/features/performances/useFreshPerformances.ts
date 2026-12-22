import { useEffect, useState } from 'react';
import type { PerformanceCatalog } from '~/types/performance';

const KEY = 'puremon:seen-performances';
const freshIds = new Set<string>();

function readSeen(): string[] | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : null;
  } catch {
    return null;
  }
}

export function useFreshPerformances(catalog: PerformanceCatalog | undefined) {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (!catalog) return;
    const seen = readSeen();
    const current = catalog.performances
      .filter((performance) => performance.status === 'published')
      .map((performance) => performance.id);
    if (seen) {
      const known = new Set(seen);
      for (const id of current) if (!known.has(id)) freshIds.add(id);
    }
    try {
      localStorage.setItem(KEY, JSON.stringify([...new Set([...(seen ?? []), ...current])]));
    } catch {}
    setFresh(new Set(freshIds));
  }, [catalog]);
  return fresh;
}
