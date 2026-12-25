import { createHash } from 'node:crypto';
import { createDatabase } from './db.mjs';

const CHECKSUM = 'select md5(public.get_performance_catalog()::text) as version';
const FULL_CATALOG = 'select public.get_performance_catalog()::text as value';

let latest = { version: null, value: null };

function keep(value) {
  latest = { version: createHash('md5').update(value).digest('hex'), value };
}

async function readCachedCopy() {
  if (!process.env.URL) return;
  const response = await fetch(`${process.env.URL}/performances/catalog.json`, {
    signal: AbortSignal.timeout(3000)
  });
  if (response.ok) keep(await response.text());
}

export async function loadPerformanceCatalogText(database = createDatabase()) {
  return database.asVisitor(async (db) => {
    const {
      rows: [{ version }]
    } = await db.query(CHECKSUM);
    if (version !== latest.version) keep((await db.query(FULL_CATALOG)).rows[0].value);
    return latest.value;
  });
}

export async function loadPerformanceCatalog(database) {
  if (latest.version === null)
    await readCachedCopy().catch((error) =>
      console.error('Cached catalog unavailable', error.message)
    );
  return JSON.parse(await loadPerformanceCatalogText(database));
}
