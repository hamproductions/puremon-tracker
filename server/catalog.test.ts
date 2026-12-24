import { afterAll, beforeAll, expect, test } from 'bun:test';
import { loadPerformanceCatalog } from './catalog.mjs';
import { createDatabase } from './db.mjs';
import { createTestPool } from './testDatabase.mjs';

let pool: Awaited<ReturnType<typeof createTestPool>>['pool'];
let exec: (sql: string) => Promise<unknown>;
let database: ReturnType<typeof createDatabase>;
const transferred: number[] = [];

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
        if (sql.includes('get_performance_catalog'))
          transferred.push(result.rows[0].value?.length ?? 0);
        return result;
      }
    };
  };
  database = createDatabase(pool as never);
});

afterAll(() => pool.end());

test('the catalog is transferred again only after it changes', async () => {
  await publish('first');
  const first = await loadPerformanceCatalog(database);
  first.songs.push('changed by a caller');
  expect(await loadPerformanceCatalog(database)).toEqual({ songs: ['first'] });
  await publish('second');
  expect(await loadPerformanceCatalog(database)).toEqual({ songs: ['second'] });
  expect(transferred.map(Boolean)).toEqual([true, false, true]);
});
