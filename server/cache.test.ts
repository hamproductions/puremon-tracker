import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createApi } from './api.mjs';
import { clearCache } from './cache.mjs';

const ORIGIN = 'https://site.test';
const realFetch = globalThis.fetch;
const context = { clientContext: { custom: { purge_api_token: 'token' } } };
let saves = true;
let cleared: string[][] = [];

const api = createApi({
  database: {
    asUser: async () => {
      if (!saves) throw Object.assign(new Error('denied'), { code: '42501' });
      return null;
    }
  } as never,
  auth: () => ({
    api: {
      getSession: async () => ({ headers: new Headers(), response: { user: { id: 'admin' } } })
    }
  }),
  dispatchUpdate: async () => {},
  clearCache: async (tags: string[]) => void cleared.push(tags)
} as never);

async function send(method: string, path: string) {
  cleared = [];
  const { status } = await api(
    new Request(ORIGIN + path, { method, headers: { origin: ORIGIN }, body: '{}' })
  );
  return { status, cleared };
}

beforeEach(() => {
  saves = true;
  process.env.SITE_ID = 'site';
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.SITE_ID;
});

test('saving public data clears the pages that show it', async () => {
  for (const [method, path, tags] of [
    ['POST', '/api/rpc/publish_performance_revision', ['setlists', 'upcoming']],
    ['POST', '/api/rpc/unpublish_performance', ['setlists', 'upcoming']],
    ['POST', '/api/rpc/restore_performance_revision', ['setlists', 'upcoming']],
    ['POST', '/api/rpc/save_performance_draft', ['upcoming']],
    ['PUT', '/api/members/momo', ['bromides', 'setlists']],
    ['PUT', '/api/collections/a', ['bromides']],
    ['DELETE', '/api/collections/a', ['bromides']],
    ['PUT', '/api/bromide-images', ['bromides']]
  ] as const)
    expect([path, await send(method, path)]).toEqual([path, { status: 200, cleared: [[...tags]] }]);
});

test('private and refused saves leave the cache alone', async () => {
  expect(await send('PUT', '/api/me/oshi/momo')).toEqual({ status: 200, cleared: [] });
  saves = false;
  expect(await send('POST', '/api/rpc/publish_performance_revision')).toEqual({
    status: 403,
    cleared: []
  });
});

test('clearing retries once when Netlify is busy and never fails the save', async () => {
  const bodies: unknown[] = [];
  const statuses = [429, 202, 500];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(null, { status: statuses.shift() });
  }) as never;
  await clearCache(['setlists'], context);
  expect(bodies).toEqual(Array(2).fill({ site_id: 'site', cache_tags: ['setlists'] }));
  await clearCache(['setlists'], context);
  await clearCache(['setlists'], {});
  expect(bodies.length).toBe(3);
});
