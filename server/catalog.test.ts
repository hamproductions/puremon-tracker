import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import type * as Catalog from './catalog.mjs';
import { createDatabase } from './db.mjs';
import { createTestPool } from './testDatabase.mjs';

let pool: Awaited<ReturnType<typeof createTestPool>>['pool'];
let exec: (sql: string) => Promise<unknown>;
let database: ReturnType<typeof createDatabase>;
const transferred: string[] = [];
let instances = 0;
let site: ReturnType<typeof Bun.serve> | undefined;

const newInstance = (): Promise<typeof Catalog> =>
  import(`./catalog.mjs?instance=${(instances += 1)}`);

function serveCopy(respond: () => Response) {
  site = Bun.serve({ port: 0, fetch: respond });
  process.env.URL = site.url.origin;
}

const publish = (song: string) =>
  exec(`create or replace function public.get_performance_catalog() returns jsonb
    language sql stable security definer as $$ select '{"songs":["${song}"]}'::jsonb $$`);

beforeAll(async () => {
  ({ pool, exec } = await createTestPool());
  const connect = pool.connect;
  pool.connect = async () => {
    const client = await connect();
    return {
      ...client,
      query: async (sql: string, values?: unknown[]) => {
        const result = await client.query(sql, values);
        if (result.rows[0]?.value) transferred.push(result.rows[0].value);
        return result;
      }
    };
  };
  database = createDatabase(pool as never);
});

beforeEach(async () => {
  await site?.stop(true);
  delete process.env.URL;
  transferred.length = 0;
});

afterAll(async () => {
  await site?.stop(true);
  delete process.env.URL;
  await pool.end();
});

test('the catalog is transferred again only after it changes', async () => {
  const { loadPerformanceCatalog } = await newInstance();
  await publish('first');
  const first = await loadPerformanceCatalog(database);
  first.songs.push('changed by a caller');
  expect(await loadPerformanceCatalog(database)).toEqual({ songs: ['first'] });
  await publish('second');
  expect(await loadPerformanceCatalog(database)).toEqual({ songs: ['second'] });
  expect(transferred).toHaveLength(2);
});

test('a new instance takes an up-to-date copy from the page cache', async () => {
  await publish('first・百瀬');
  const copy = await (await newInstance()).loadPerformanceCatalogText(database);
  serveCopy(() => new Response(copy));
  transferred.length = 0;
  const { loadPerformanceCatalog } = await newInstance();
  expect(await loadPerformanceCatalog(database)).toEqual({ songs: ['first・百瀬'] });
  expect(transferred).toHaveLength(0);
});

test('an outdated, broken or missing copy is replaced by the database', async () => {
  await publish('second');
  for (const respond of [
    () => new Response('{"songs": ["first"]}'),
    () => new Response('<html>'),
    () => new Response('unavailable', { status: 503 })
  ]) {
    serveCopy(respond);
    const { loadPerformanceCatalog } = await newInstance();
    expect(await loadPerformanceCatalog(database)).toEqual({ songs: ['second'] });
    await site?.stop(true);
  }
  expect(transferred).toHaveLength(3);
});

test('the cached file itself never asks for its own copy', async () => {
  let requests = 0;
  serveCopy(() => new Response(String((requests += 1))));
  await (await newInstance()).loadPerformanceCatalogText(database);
  expect(requests).toBe(0);
});
