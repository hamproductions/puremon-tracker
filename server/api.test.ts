import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createApi } from './api.mjs';
import { createAuth } from './auth.mjs';
import { createDatabase, createPool, describeDatabase } from './db.mjs';
import { importSupabaseUsers } from './supabaseImport.mjs';
import { createTestPool } from './testDatabase.mjs';

const ORIGIN = 'https://site.test';
const FAN = '11111111-1111-4111-8111-111111111111';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const OLD_DUPLICATE = '33333333-3333-4333-8333-333333333333';
const BOT = '44444444-4444-4444-8444-444444444444';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);

const xUsers: Record<string, { id: string; name: string; username: string }> = {
  fan: { id: '1001', name: 'Fan', username: 'fan_x' },
  admin: { id: '1002', name: 'Admin', username: 'admin_x' },
  fresh: { id: '1003', name: 'Fresh', username: 'fresh_x' },
  mallory: { id: '1004', name: 'Mallory', username: 'mallory_x' },
  adminAlt: { id: '1005', name: 'Admin alt', username: 'admin_alt' },
  late: { id: '1998', name: 'Late', username: 'late_x' }
};

const supabaseUsers = `
insert into auth.users (id, email, raw_user_meta_data) values
  ('${FAN}', null, '{"user_name":"fan_x","full_name":"Fan"}'),
  ('${ADMIN}', 'admin@example.test', '{"user_name":"admin_x","full_name":"Admin"}'),
  ('${OLD_DUPLICATE}', 'fan-old@example.test', '{"user_name":"fan_x","full_name":"Fan old"}'),
  ('${BOT}', 'Bot@Example.test', '{}');
insert into auth.identities (user_id, provider, provider_id, last_sign_in_at) values
  ('${FAN}', 'x', '1001', '2026-12-01'),
  ('${OLD_DUPLICATE}', 'twitter', '1001', '2026-06-01'),
  ('${ADMIN}', 'x', '1002', '2026-12-01'),
  ('${ADMIN}', 'twitter', '1005', '2026-07-01'),
  ('${BOT}', 'email', '${BOT}', '2026-12-01');
update public.profiles set is_admin = true where id in ('${ADMIN}', '${BOT}');
insert into public.ownership (user_id, bromide_id, count) values ('${FAN}', 'floral:momo:L:1', 2);`;

let pool: Awaited<ReturnType<typeof createTestPool>>['pool'];
let exec: (sql: string) => Promise<unknown>;
let database: ReturnType<typeof createDatabase>;
let api: (request: Request) => Promise<Response>;
let readOnly = false;
let dispatched: unknown[] = [];
const cookies: Record<string, string> = {};
const realFetch = globalThis.fetch;

async function call(
  method: string,
  path: string,
  { as, body, origin = ORIGIN }: { as?: string; body?: unknown; origin?: string | null } = {}
) {
  const headers = new Headers();
  if (as) headers.set('cookie', cookies[as]);
  if (origin && method !== 'GET') headers.set('origin', origin);
  const binary = Buffer.isBuffer(body);
  if (body !== undefined && !binary) headers.set('content-type', 'application/json');
  const response = await api(
    new Request(ORIGIN + path, {
      method,
      headers,
      body: body === undefined ? undefined : binary ? new Uint8Array(body) : JSON.stringify(body)
    })
  );
  const type = response.headers.get('content-type') ?? '';
  return {
    status: response.status,
    headers: response.headers,
    data: type.includes('json') ? await response.json() : await response.arrayBuffer()
  };
}

const cookieHeader = (response: { headers: Headers }) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

async function signIn(name: string) {
  const start = await call('POST', '/api/auth/sign-in/social', {
    body: { provider: 'twitter', callbackURL: '/' }
  });
  const authorize = new URL(start.data.url);
  const response = await api(
    new Request(
      `${ORIGIN}/api/auth/callback/twitter?code=${name}&state=${authorize.searchParams.get('state')}`,
      { headers: { cookie: cookieHeader(start) } }
    )
  );
  cookies[name] = cookieHeader(response);
  return { authorize, response };
}

beforeAll(async () => {
  ({ pool, exec } = await createTestPool({ beforeIdentity: supabaseUsers }));
  database = createDatabase(pool);
  const auth = createAuth({
    pool,
    baseURL: ORIGIN,
    secret: 'test-secret-test-secret-test-secret-0',
    clientId: 'client',
    clientSecret: 'secret'
  });
  api = createApi({
    database,
    auth: () => auth,
    beforeLogin: () => importSupabaseUsers(database),
    dispatchUpdate: async (options: unknown) => void dispatched.push(options),
    readOnly: () => readOnly
  });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.x.com') throw new Error(`Unexpected request to ${url}`);
    if (url.pathname === '/2/oauth2/token') {
      const code = new URLSearchParams(String(init?.body)).get('code');
      return Response.json({ access_token: code, refresh_token: 'refresh', token_type: 'bearer' });
    }
    if (url.searchParams.get('user.fields') === 'confirmed_email')
      return new Response('{}', { status: 403 });
    const token = new Headers(init?.headers).get('authorization')!.replace('Bearer ', '');
    return Response.json({ data: { ...xUsers[token] } });
  }) as typeof fetch;
  for (const name of ['fan', 'admin', 'mallory']) await signIn(name);
}, 60_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  await pool.end();
});

beforeEach(() => {
  readOnly = false;
  dispatched = [];
});

describe('identity import', () => {
  test('keeps user IDs and gives a duplicated X account to its latest user', async () => {
    const accounts = await database.json(
      'select user_id, provider_id, account_id from public.auth_accounts where account_id <= $1 order by account_id',
      ['1002']
    );
    expect(accounts).toEqual([
      { user_id: FAN, provider_id: 'twitter', account_id: '1001' },
      { user_id: ADMIN, provider_id: 'twitter', account_id: '1002' }
    ]);
    const users = await database.json(
      'select id, email from public.auth_users where id = any($1::uuid[]) order by id',
      [[FAN, ADMIN, OLD_DUPLICATE, BOT]]
    );
    expect(users).toEqual([
      { id: FAN, email: '1001@twitter.placeholder.invalid' },
      { id: ADMIN, email: '1002@twitter.placeholder.invalid' },
      { id: OLD_DUPLICATE, email: `${OLD_DUPLICATE}@user.placeholder.invalid` },
      { id: BOT, email: 'bot@example.test' }
    ]);
  });

  test('can run again and picks up Supabase sign-ups made after the first import', async () => {
    const late = '55555555-5555-4555-8555-555555555555';
    await exec(
      `insert into auth.users (id, raw_user_meta_data) values ('${late}', '{"user_name":"late_x"}')`
    );
    await exec(
      `insert into auth.identities (user_id, provider, provider_id) values ('${late}', 'x', '1999')`
    );
    const first = await database.rpc('import_supabase_users');
    expect(await database.rpc('import_supabase_users')).toEqual(first);
    expect(first.duplicateXAccounts).toBe(1);
    expect(
      await database.first('select user_id from public.auth_accounts where account_id = $1', [
        '1999'
      ])
    ).toEqual({ user_id: late });
    expect(
      await database.first('select handle from public.profiles where id = $1', [late])
    ).toEqual({ handle: 'late_x' });
  });

  test('moves every user reference off Supabase Auth', async () => {
    const references = await database.json(
      `select confrelid::regclass::text as target, count(*)::int as total from pg_constraint
       where contype = 'f' and confrelid in ('auth.users'::regclass, 'public.auth_users'::regclass)
       and connamespace = 'public'::regnamespace group by 1`
    );
    expect(references).toEqual([{ target: 'auth_users', total: 13 }]);
  });

  test('keeps a Supabase sign-up made after the import, and every X account of one user', async () => {
    const id = '66666666-6666-4666-8666-666666666666';
    await exec(`
      insert into auth.users (id, raw_user_meta_data) values ('${id}', '{"user_name":"late_x"}');
      insert into auth.identities (user_id, provider, provider_id) values ('${id}', 'x', '1998');
      insert into public.ownership (user_id, bromide_id, count) values ('${id}', 'a', 1);`);
    await signIn('late');
    expect((await call('GET', '/api/me', { as: 'late' })).data.profile.id).toBe(id);
    expect((await call('GET', '/api/me/ownership', { as: 'late' })).data.length).toBe(1);
    await signIn('adminAlt');
    expect((await call('GET', '/api/me', { as: 'adminAlt' })).data.profile.id).toBe(ADMIN);
  });

  test('a reused email address does not block the import', async () => {
    const id = '88888888-8888-4888-8888-888888888888';
    await exec(`insert into auth.users (id, email) values ('${id}', 'bot@example.test')`);
    await database.rpc('import_supabase_users');
    expect(await database.first('select email from public.auth_users where id = $1', [id])).toEqual(
      { email: `${id}@user.placeholder.invalid` }
    );
  });

  test('reports X accounts already claimed by another user', async () => {
    const id = '77777777-7777-4777-8777-777777777777';
    await exec(`
      insert into auth.users (id) values ('${id}');
      insert into auth.identities (user_id, provider, provider_id, last_sign_in_at)
        values ('${id}', 'x', '1004', now());`);
    expect((await database.rpc('import_supabase_users')).claimedByOtherUsers).toBe(1);
    await exec(`delete from auth.users where id = '${id}'`);
  });
});

describe('X login', () => {
  test('returns imported users to their existing account and data', async () => {
    const me = await call('GET', '/api/me', { as: 'fan' });
    expect(me.data.profile).toMatchObject({ id: FAN, handle: 'fan_x', isAdmin: false });
    expect((await call('GET', '/api/me/ownership', { as: 'fan' })).data).toEqual([
      { bromide_id: 'floral:momo:L:1', count: 2 }
    ]);
  });

  test('requests basic scopes only and stores no X tokens', async () => {
    const { authorize, response } = await signIn('fresh');
    expect(authorize.origin + authorize.pathname).toBe('https://x.com/i/oauth2/authorize');
    expect(authorize.searchParams.get('scope')).toBe('users.read tweet.read');
    expect(authorize.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/twitter`);
    expect(response.status).toBe(302);
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.includes('session_token'))!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(
      await database.first(
        `select a.access_token, a.refresh_token, p.handle, p.is_admin from public.auth_accounts a
         join public.profiles p on p.id = a.user_id where a.account_id = '1003'`
      )
    ).toEqual({ access_token: null, refresh_token: null, handle: 'fresh_x', is_admin: false });
  });

  test('exposes only the login endpoints and signs out', async () => {
    for (const path of ['update-user', 'sign-up/email', 'sign-in/email', 'change-email'])
      expect((await call('POST', `/api/auth/${path}`, { as: 'fan', body: {} })).status).toBe(404);
    await signIn('fresh');
    expect((await call('GET', '/api/me', { as: 'fresh' })).data.profile).not.toBeNull();
    expect((await call('POST', '/api/auth/sign-out', { as: 'fresh', body: {} })).status).toBe(200);
    expect((await call('GET', '/api/me', { as: 'fresh' })).data.profile).toBeNull();
  });

  test('rejects forged session cookies', async () => {
    cookies.forged = '__Secure-better-auth.session_token=abc.def';
    expect((await call('GET', '/api/me', { as: 'forged' })).data.profile).toBeNull();
  });
});

describe('access rules', () => {
  test('visitors read public data only', async () => {
    const catalog = await call('GET', '/api/catalog');
    expect(catalog.data.members.length).toBeGreaterThan(0);
    expect(catalog.data.collections.length).toBeGreaterThan(0);
    expect((await call('GET', '/api/rpc/get_performance_catalog')).status).toBe(200);
    expect((await call('GET', '/api/rpc/get_upcoming_performances')).data).toEqual([]);
    for (const [method, path] of [
      ['GET', '/api/me/ownership'],
      ['GET', '/api/submissions'],
      ['PUT', '/api/collections/x'],
      ['PUT', '/api/bromide-images'],
      ['POST', '/api/images?bromideId=a'],
      ['POST', '/api/performance-updates'],
      ['POST', '/api/rpc/get_performance_admin_catalog']
    ])
      expect([
        path,
        (await call(method, path, { body: method === 'GET' ? undefined : {} })).status
      ]).toEqual([path, 401]);
  });

  test('unlisted database functions are unreachable', async () => {
    for (const name of ['import_supabase_users', 'delete_collection', 'is_admin'])
      expect((await call('POST', `/api/rpc/${name}`, { as: 'admin', body: {} })).status).toBe(404);
  });

  test('fans cannot reach admin operations', async () => {
    const collection = {
      title: 'x',
      kind: 'flat',
      member_ids: [],
      numbers: [1],
      created_at: '2026-01-01'
    };
    expect(
      (await call('PUT', '/api/collections/hack', { as: 'fan', body: collection })).status
    ).toBe(403);
    expect(
      (await call('PUT', '/api/members/momo', { as: 'fan', body: { name: 'x' } })).status
    ).toBeGreaterThanOrEqual(400);
    expect((await call('DELETE', '/api/collections/floral', { as: 'fan' })).status).toBe(400);
    expect(
      (await call('PUT', '/api/bromide-images', { as: 'fan', body: { images: { a: '/x' } } }))
        .status
    ).toBe(403);
    for (const name of [
      'get_performance_admin_catalog',
      'get_performance_ingest_inbox',
      'get_performance_automation_status'
    ])
      expect((await call('POST', `/api/rpc/${name}`, { as: 'fan', body: {} })).status).toBe(400);
    expect((await call('POST', '/api/performance-updates', { as: 'fan', body: {} })).status).toBe(
      400
    );
    expect(dispatched).toEqual([]);
    expect(
      (await call('GET', '/api/catalog')).data.collections.some(
        (c: { id: string }) => c.id === 'floral'
      )
    ).toBe(true);
  });

  test('users only see and change their own records', async () => {
    expect((await call('GET', '/api/me/ownership', { as: 'mallory' })).data).toEqual([]);
    await call('PUT', '/api/me/ownership', { as: 'mallory', body: {} });
    expect((await call('GET', '/api/me/ownership', { as: 'fan' })).data.length).toBe(1);
  });

  test('blocks cross-origin writes and pauses writes in maintenance', async () => {
    for (const origin of [null, 'https://evil.test'])
      expect((await call('PUT', '/api/me/oshi/momo', { as: 'fan', origin })).status).toBe(403);
    readOnly = true;
    expect((await call('PUT', '/api/me/oshi/momo', { as: 'fan' })).status).toBe(503);
    expect((await call('GET', '/api/catalog')).status).toBe(200);
    readOnly = false;
    expect((await call('GET', '/api/me/oshi', { as: 'fan' })).data).toEqual([]);
  });
});

describe('account data', () => {
  test('ownership, oshi, preferences and attendance persist', async () => {
    await call('PUT', '/api/me/ownership/floral%3Amomo%3AL%3A2', {
      as: 'mallory',
      body: { count: 3 }
    });
    await call('PUT', '/api/me/ownership/floral%3Amomo%3AL%3A2', {
      as: 'mallory',
      body: { count: 4 }
    });
    expect((await call('GET', '/api/me/ownership', { as: 'mallory' })).data).toEqual([
      { bromide_id: 'floral:momo:L:2', count: 4 }
    ]);
    await call('PUT', '/api/me/ownership', { as: 'mallory', body: { a: 1, b: 0 } });
    expect((await call('GET', '/api/me/ownership', { as: 'mallory' })).data).toEqual([
      { bromide_id: 'a', count: 1 }
    ]);
    await call('PUT', '/api/me/ownership/a', { as: 'mallory', body: { count: 0 } });
    expect((await call('GET', '/api/me/ownership', { as: 'mallory' })).data).toEqual([]);
    expect(
      (await call('PUT', '/api/me/ownership/a', { as: 'mallory', body: { count: -1 } })).status
    ).toBe(400);

    await call('PUT', '/api/me/oshi/momo', { as: 'mallory' });
    await call('PUT', '/api/me/oshi/reina', { as: 'mallory' });
    await call('PUT', '/api/me/oshi/reina', { as: 'mallory' });
    await call('DELETE', '/api/me/oshi/momo', { as: 'mallory' });
    expect((await call('GET', '/api/me/oshi', { as: 'mallory' })).data).toEqual(['reina']);

    const key = '/api/me/preferences/puremon%3Aview';
    expect((await call('GET', key, { as: 'mallory' })).data).toBeNull();
    for (const value of [{ compact: true }, false, ['a'], 'text', null]) {
      await call('PUT', key, { as: 'mallory', body: { value } });
      expect((await call('GET', key, { as: 'mallory' })).data).toEqual({ value });
    }

    const ids = Array.from(
      { length: 1200 },
      (_, index) => `live-${String(index).padStart(4, '0')}`
    );
    await call('PUT', '/api/me/attendance', { as: 'mallory', body: { ids, attended: true } });
    expect((await call('GET', '/api/me/attendance', { as: 'mallory' })).data).toEqual(ids);
    await call('PUT', '/api/me/attendance', {
      as: 'mallory',
      body: { ids: ids.slice(1), attended: false }
    });
    expect((await call('GET', '/api/me/attendance', { as: 'mallory' })).data).toEqual([
      'live-0000'
    ]);
  });
});

describe('images and submissions', () => {
  test('login returns to the page it started from, also after a cancelled login', async () => {
    const page = '/songs/%E5%90%9B%E3%81%8C%E3%81%84%E3%81%9F%E6%B8%9A--1?from=2026-01&c=x%3A1';
    const start = (callbackURL: string) =>
      call('POST', '/api/auth/sign-in/social', {
        body: { provider: 'twitter', callbackURL, errorCallbackURL: callbackURL }
      });
    const finish = async (query: string) => {
      const started = await start(page);
      const state = new URL(started.data.url).searchParams.get('state');
      const response = await api(
        new Request(`${ORIGIN}/api/auth/callback/twitter?${query}&state=${state}`, {
          headers: { cookie: cookieHeader(started) }
        })
      );
      return new URL(response.headers.get('location')!, ORIGIN);
    };
    expect((await finish('code=fan')).href).toBe(ORIGIN + page);
    const cancelled = await finish('error=access_denied');
    expect(cancelled.origin + cancelled.pathname).toBe(ORIGIN + page.split('?')[0]);
    expect(cancelled.searchParams.get('c')).toBe('x:1');
    expect((await start('https://evil.test/')).status).toBe(403);
    expect((await start('//evil.test/')).status).toBe(403);
  });

  test('a submitted image is reviewed, published, replaced and cleaned up', async () => {
    const upload = await call('POST', '/api/images?bromideId=floral%3Amomo%3AL%3A1', {
      as: 'fan',
      body: JPEG
    });
    expect(upload.status).toBe(201);
    const { url } = upload.data;
    expect(url).toMatch(/^\/images\/bromides\/floral%3Amomo%3AL%3A1\/[0-9a-f-]+\.jpg$/);
    const image = await call('GET', url);
    expect(Buffer.from(image.data)).toEqual(JPEG);
    expect(image.headers.get('content-type')).toBe('image/jpeg');

    const submission = {
      id: 's1',
      bromide_id: 'floral:momo:L:1',
      image_url: url,
      note: null,
      created_at: '2026-12-24T00:00:00Z'
    };
    const forged = {
      ...submission,
      status: 'approved',
      submitted_by: ADMIN,
      submitted_handle: 'admin_x'
    };
    expect((await call('POST', '/api/submissions', { as: 'fan', body: [forged] })).status).toBe(
      200
    );
    expect((await call('GET', '/api/submissions', { as: 'mallory' })).data).toEqual([]);
    const [pending] = (await call('GET', '/api/submissions', { as: 'admin' })).data;
    expect(pending).toMatchObject({
      id: 's1',
      status: 'pending',
      submitted_by: FAN,
      submitted_handle: 'fan_x'
    });

    await call('DELETE', `/api/images?url=${encodeURIComponent(url)}`, { as: 'admin' });
    expect((await call('GET', url)).status).toBe(200);
    expect(
      (await call('PATCH', '/api/submissions/s1', { as: 'fan', body: { status: 'approved' } })).data
    ).toEqual({ updated: false });
    expect(
      (await call('PATCH', '/api/submissions/s1', { as: 'admin', body: { status: 'approved' } }))
        .data
    ).toEqual({ updated: true });
    expect(
      (await call('PATCH', '/api/submissions/s1', { as: 'admin', body: { status: 'rejected' } }))
        .data
    ).toEqual({ updated: false });
    await call('PUT', '/api/bromide-images', {
      as: 'admin',
      body: { images: { 'floral:momo:L:1': url } }
    });
    expect((await call('GET', '/api/catalog')).data.images).toEqual([
      { bromide_id: 'floral:momo:L:1', image_url: url }
    ]);

    await call('DELETE', `/api/images?url=${encodeURIComponent(url)}`, { as: 'admin' });
    expect((await call('GET', url)).status).toBe(200);
    await call('PUT', '/api/bromide-images', {
      as: 'admin',
      body: { images: { 'floral:momo:L:1': null } }
    });
    await call('DELETE', `/api/images?url=${encodeURIComponent(url)}`, { as: 'fan' });
    expect((await call('GET', url)).status).toBe(200);
    await call('DELETE', `/api/images?url=${encodeURIComponent(url)}`, { as: 'admin' });
    expect((await call('GET', url)).status).toBe(404);
  });

  test('a disguised link to a published image cannot delete it', async () => {
    const id = 'floral:reina:L:1';
    const { url } = (
      await call('POST', `/api/images?bromideId=${encodeURIComponent(id)}`, {
        as: 'admin',
        body: JPEG
      })
    ).data;
    await call('PUT', '/api/bromide-images', { as: 'admin', body: { images: { [id]: url } } });
    const path = url.replace('/images/bromides/', '');
    for (const disguised of [
      `${url}?x`,
      `https://evil.test/storage/v1/object/public/bromides/${path}`,
      url.replaceAll('%3A', ':')
    ]) {
      const row = {
        id: 's3',
        bromide_id: id,
        image_url: disguised,
        created_at: '2026-12-24T00:00:00Z'
      };
      expect((await call('POST', '/api/submissions', { as: 'fan', body: [row] })).status).toBe(400);
      await call('DELETE', `/api/images?url=${encodeURIComponent(disguised)}`, { as: 'admin' });
    }
    expect((await call('GET', url)).status).toBe(200);
  });

  test('a photo that waits for review does not hold back the others', async () => {
    const upload = async (id: string) =>
      (
        await call('POST', `/api/images?bromideId=${encodeURIComponent(id)}`, {
          as: 'fan',
          body: JPEG
        })
      ).data.url;
    const row = async (id: string, bromide_id: string) => ({
      id,
      bromide_id,
      image_url: await upload(bromide_id),
      note: null,
      created_at: '2026-12-24T00:00:00Z'
    });
    const send = (rows: unknown[]) => call('POST', '/api/submissions', { as: 'fan', body: rows });
    const waiting = await row('w1', 'floral:rina:L:1');
    expect((await send([waiting])).data).toEqual({ waiting: [] });
    expect((await send([waiting])).data).toEqual({ waiting: [] });

    const batch = [await row('w2', 'floral:rina:L:1'), await row('w3', 'floral:rina:L:2')];
    const sent = await send(batch);
    expect(sent.status).toBe(200);
    expect(sent.data).toEqual({ waiting: ['floral:rina:L:1'] });
    const pending = (await call('GET', '/api/submissions', { as: 'admin' })).data;
    const ids = pending.map((item: { id: string }) => item.id);
    expect(ids).toContain('w1');
    expect(ids).toContain('w3');
    expect(ids).not.toContain('w2');
  });

  test('image rows cannot be written outside the API', async () => {
    const attempt = database.asUser(FAN, (db) =>
      db.query(
        `insert into public.bromide_files (path, content_type, bytes) values ('x', 'image/jpeg', 'x')`
      )
    );
    await expect(attempt).rejects.toThrow('permission denied');
  });

  test('rejects unsupported uploads and foreign submission links', async () => {
    const post = (body: Buffer, id = 'a') =>
      call('POST', `/api/images?bromideId=${id}`, { as: 'fan', body });
    expect((await post(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status).toBe(415);
    expect((await post(Buffer.concat([JPEG, Buffer.alloc(4 * 1024 * 1024)]))).status).toBe(413);
    expect((await post(JPEG, '..%2Fx')).status).toBe(400);
    const submission = {
      id: 's2',
      bromide_id: 'a',
      image_url: 'https://evil.test/x.jpg',
      created_at: '2026-12-24T00:00:00Z'
    };
    expect((await call('POST', '/api/submissions', { as: 'fan', body: [submission] })).status).toBe(
      400
    );
  });

  test('admins create and delete a collection together with its images', async () => {
    const collection = {
      title: 'Test',
      kind: 'flat',
      member_ids: ['momo'],
      numbers: [1, 2],
      sizes: ['L'],
      slots: [{ no: 1 }],
      created_at: '2026-01-01T00:00:00Z'
    };
    expect(
      (await call('PUT', '/api/collections/test-set', { as: 'admin', body: collection })).status
    ).toBe(200);
    const find = async () =>
      (await call('GET', '/api/catalog')).data.collections.find(
        (c: { id: string }) => c.id === 'test-set'
      );
    expect(await find()).toMatchObject({ ...collection, created_at: '2026-01-01T00:00:00+00:00' });
    const { url } = (
      await call('POST', '/api/images?bromideId=test-set%3Aflat%3AL%3A1', {
        as: 'admin',
        body: JPEG
      })
    ).data;
    await call('PUT', '/api/bromide-images', {
      as: 'admin',
      body: { images: { 'test-set:flat:L:1': url } }
    });
    expect((await call('DELETE', '/api/collections/test-set', { as: 'admin' })).status).toBe(200);
    expect(await find()).toBeUndefined();
    expect((await call('GET', url)).status).toBe(404);
  });
});

describe('back office', () => {
  test('admins read the back office and trigger updates', async () => {
    const catalog = await call('POST', '/api/rpc/get_performance_admin_catalog', {
      as: 'admin',
      body: {}
    });
    expect(catalog.data.version).toBe(1);
    expect(
      (await call('POST', '/api/rpc/get_performance_automation_status', { as: 'admin', body: {} }))
        .data.running
    ).toBe(false);
    expect(
      (
        await call('POST', '/api/performance-updates', {
          as: 'admin',
          body: { eventIds: ['500341'] }
        })
      ).status
    ).toBe(202);
    expect(
      (await call('POST', '/api/performance-updates', { as: 'admin', body: { eventIds: ['x'] } }))
        .status
    ).toBe(400);
    expect(dispatched).toEqual([{ eventIds: ['500341'] }]);
  });

  test('database errors keep their message for admins', async () => {
    const result = await call('POST', '/api/rpc/update_performance_automation_job', {
      as: 'admin',
      body: { p_event_id: 'missing', p_action: 'retry' }
    });
    expect(result.status).toBe(400);
    expect(result.data.message).toBe('automation job was not found or is already completed');
  });
});

describe('connection guards', () => {
  test('names the exact database, including pooler users and host overrides', () => {
    const pooler = 'pooler.example.test:6543/postgres?sslmode=verify-full';
    expect(describeDatabase(`postgres://postgres.one:p@${pooler}`).name).not.toBe(
      describeDatabase(`postgres://postgres.two:p@${pooler}`).name
    );
    expect(describeDatabase('postgres://u:p@localhost/db?host=db.example.test')).toMatchObject({
      name: 'u@db.example.test:5432/db',
      live: true
    });
    expect(describeDatabase('postgres://u:p@localhost/db').live).toBe(false);
  });

  test('refuses unencrypted remote connections', () => {
    expect(() => createPool('postgres://u:p@db.example.test/db')).toThrow('sslmode');
  });
});
