import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function createPool(pglite) {
  let tail = Promise.resolve();
  const lock = () => {
    let release;
    const previous = tail;
    tail = new Promise((resolve) => (release = resolve));
    return previous.then(() => release);
  };
  const run = async (sql, values) => {
    const result = await pglite.query(sql, values);
    return {
      rows: result.rows,
      rowCount: result.affectedRows ?? result.rows.length,
      command: sql.trim().split(/\s/)[0].toUpperCase()
    };
  };
  const connect = async () => {
    const release = await lock();
    return { query: run, release };
  };
  return {
    connect,
    async query(sql, values) {
      const client = await connect();
      try {
        return await client.query(sql, values);
      } finally {
        client.release();
      }
    },
    end: () => pglite.close()
  };
}

export async function createTestPool({ beforeIdentity } = {}) {
  const { window } = globalThis;
  delete globalThis.window;
  const pglite = await PGlite.create().finally(() => {
    if (window) globalThis.window = window;
  });
  await pglite.exec(read('db/bootstrap.sql'));
  for (const name of readdirSync(join(root, 'supabase/migrations')).sort()) {
    if (name === '0023_app_identity.sql' && beforeIdentity) await pglite.exec(beforeIdentity);
    await pglite.exec(read(`supabase/migrations/${name}`));
  }
  return { pool: createPool(pglite), exec: (sql) => pglite.exec(sql) };
}
