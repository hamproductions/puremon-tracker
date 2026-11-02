import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PerformanceCatalog } from '~/types/performance';
import { isPerformanceCatalog } from './catalogData';

let prerenderSnapshot: Promise<PerformanceCatalog | null> | undefined;

export function readPerformanceSnapshotForPrerender(cache = true) {
  if (!cache) return readSnapshot();
  prerenderSnapshot ??= readSnapshot();
  return prerenderSnapshot;
}

async function readSnapshot(): Promise<PerformanceCatalog | null> {
  try {
    const contents = await readFile(
      resolve(process.cwd(), 'public/performances/catalog.json'),
      'utf8'
    );
    const catalog: unknown = JSON.parse(contents);
    if (!isPerformanceCatalog(catalog)) {
      throw new Error('Performance snapshot has an invalid format.');
    }
    return catalog;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
      return null;
    throw error;
  }
}
