import { isAuthRequest } from './auth.mjs';
import { cacheUntilCleared } from './cache.mjs';
import { loadPerformanceCatalog } from './catalog.mjs';
import { deleteUnusedImages, imagePath, isSiteImage, readImage, saveImage } from './images.mjs';

const PUBLIC_RPC = {
  get_performance_catalog: { cacheTag: 'setlists', load: loadPerformanceCatalog },
  get_upcoming_performances: {
    cacheTag: 'upcoming',
    load: (database) => database.asVisitor((db) => db.rpc('get_upcoming_performances'))
  }
};
const RPC_CLEARS = {
  save_performance_draft: ['upcoming'],
  publish_performance_revision: ['setlists', 'upcoming'],
  unpublish_performance: ['setlists', 'upcoming'],
  restore_performance_revision: ['setlists', 'upcoming'],
  update_performance_automation_job: ['upcoming']
};
const USER_RPC = new Set([
  'get_performance_admin_catalog',
  'get_performance_ingest_inbox',
  'list_performance_revisions',
  'save_performance_draft',
  'publish_performance_revision',
  'unpublish_performance',
  'restore_performance_revision',
  'get_performance_automation_status',
  'update_performance_automation_job'
]);
const COLLECTION_COLUMNS = [
  'id',
  'title',
  'description',
  'release_date',
  'kind',
  'member_ids',
  'numbers',
  'sizes',
  'slots',
  'items',
  'created_at'
];
const MEMBER_COLUMNS = [
  'id',
  'name',
  'name_kana',
  'nickname',
  'color',
  'order',
  'joined_on',
  'left_on'
];
const ATTENDANCE_PREFIX = 'attended:';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (value, { status = 200, headers = {} } = {}) =>
  new Response(JSON.stringify(value ?? null), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }
  });

const pick = (row, columns) =>
  Object.fromEntries(columns.map((column) => [column, row?.[column] ?? null]));

function requireValue(condition, message) {
  if (!condition) throw new HttpError(400, message);
}

const isText = (value) => typeof value === 'string' && value.length > 0 && value.length <= 500;
const isCount = (value) => Number.isInteger(value) && value >= 0 && value <= 1_000_000;

function databaseError(error) {
  const messages = { 42501: [403, 'permission denied'], 23505: [409, 'already exists'] };
  if (messages[error.code]) return new HttpError(...messages[error.code]);
  if (error.code === 'P0001') return new HttpError(400, error.message);
  if (/^(22|23)/.test(error.code ?? '')) return new HttpError(400, 'invalid data');
  return null;
}

const routes = {
  'GET /catalog': {
    public: true,
    cacheTag: 'bromides',
    run: async ({ db }) => ({
      members: await db.json('select * from public.members order by "order"'),
      collections: await db.json('select * from public.collections'),
      images: await db.json('select bromide_id, image_url from public.bromide_images')
    })
  },
  'GET /events/:year': {
    public: true,
    cacheTag: 'events,setlists',
    run: ({ db, params }) => {
      requireValue(/^(?:all|20\d{2})$/.test(params.year), 'invalid year');
      return db.rpc('get_group_events', {
        p_year: params.year === 'all' ? null : Number(params.year)
      });
    }
  },
  'PUT /collections/:id': {
    clears: ['bromides'],
    run: async ({ db, params, body }) => {
      const row = { ...pick(body, COLLECTION_COLUMNS), id: params.id };
      await db.insert('collections', [row], { conflict: ['id'] });
    }
  },
  'DELETE /collections/:id': {
    clears: ['bromides'],
    run: async ({ db, params }) => {
      const urls = await db.json(
        `select image_url from public.bromide_images where starts_with(bromide_id, $1)
         union select image_url from public.submissions where starts_with(bromide_id, $1)`,
        [`${params.id}:`]
      );
      await db.rpc('delete_collection', { p_collection_id: params.id });
      await deleteUnusedImages(
        db,
        urls.map((row) => row.image_url)
      );
    }
  },
  'PUT /members/:id': {
    clears: ['bromides', 'setlists'],
    run: async ({ db, params, body }) => {
      const row = { ...pick(body, MEMBER_COLUMNS), id: params.id };
      await db.insert('members', [row], { conflict: ['id'] });
    }
  },
  'PUT /bromide-images': {
    clears: ['bromides'],
    run: async ({ db, body }) => {
      const entries = Object.entries(body?.images ?? {});
      requireValue(
        entries.every(([id, url]) => isText(id) && (url === null || isText(url))),
        'invalid images'
      );
      await db.insert(
        'bromide_images',
        entries
          .filter(([, url]) => url)
          .map(([bromide_id, image_url]) => ({ bromide_id, image_url })),
        { conflict: ['bromide_id'] }
      );
      for (const [id, url] of entries)
        if (!url) await db.query('delete from public.bromide_images where bromide_id = $1', [id]);
    }
  },
  'DELETE /images': {
    run: ({ db, url }) => deleteUnusedImages(db, [url.searchParams.get('url')])
  },
  'GET /me/ownership': {
    run: ({ db }) =>
      db.json('select bromide_id, count from public.ownership where user_id = auth.uid()')
  },
  'PUT /me/ownership': {
    run: async ({ db, user, body }) => {
      const entries = Object.entries(body ?? {});
      requireValue(
        entries.every(([id, count]) => isText(id) && isCount(count)),
        'invalid counts'
      );
      await db.query('delete from public.ownership where user_id = auth.uid()');
      await db.insert(
        'ownership',
        entries
          .filter(([, count]) => count > 0)
          .map(([bromide_id, count]) => ({
            user_id: user.id,
            bromide_id,
            count,
            updated_at: new Date()
          }))
      );
    }
  },
  'PUT /me/ownership/:id': {
    run: async ({ db, user, params, body }) => {
      requireValue(isCount(body?.count), 'invalid count');
      if (body.count === 0)
        await db.query(
          'delete from public.ownership where user_id = auth.uid() and bromide_id = $1',
          [params.id]
        );
      else
        await db.insert(
          'ownership',
          [
            {
              user_id: user.id,
              bromide_id: params.id,
              count: body.count,
              updated_at: new Date()
            }
          ],
          { conflict: ['user_id', 'bromide_id'] }
        );
    }
  },
  'GET /me/oshi': {
    run: async ({ db }) =>
      (
        await db.json(
          'select member_id from public.oshi where user_id = auth.uid() order by created_at'
        )
      ).map((row) => row.member_id)
  },
  'PUT /me/oshi/:id': {
    run: async ({ db, user, params }) => {
      await db.insert(
        'oshi',
        [{ user_id: user.id, member_id: params.id, created_at: new Date() }],
        { conflict: ['user_id', 'member_id'] }
      );
    }
  },
  'DELETE /me/oshi/:id': {
    run: async ({ db, params }) => {
      await db.query('delete from public.oshi where user_id = auth.uid() and member_id = $1', [
        params.id
      ]);
    }
  },
  'GET /me/preferences/:key': {
    run: ({ db, params }) =>
      db.first(
        'select value from public.user_preferences where user_id = auth.uid() and key = $1',
        [params.key]
      )
  },
  'PUT /me/preferences/:key': {
    run: async ({ db, params, body }) => {
      requireValue(body && 'value' in body && isText(params.key), 'invalid preference');
      await db.query(
        `insert into public.user_preferences (user_id, key, value, updated_at)
         values (auth.uid(), $1, $2::jsonb, now())
         on conflict (user_id, key) do update
         set value = excluded.value, updated_at = excluded.updated_at`,
        [params.key, JSON.stringify(body.value)]
      );
    }
  },
  'GET /me/attendance': {
    run: async ({ db }) =>
      (
        await db.json(
          `select key from public.user_preferences
           where user_id = auth.uid() and starts_with(key, $1) order by key`,
          [ATTENDANCE_PREFIX]
        )
      ).map((row) => row.key.slice(ATTENDANCE_PREFIX.length))
  },
  'PUT /me/attendance': {
    run: async ({ db, body }) => {
      requireValue(
        Array.isArray(body?.ids) && body.ids.every(isText) && typeof body.attended === 'boolean',
        'invalid attendance'
      );
      const keys = JSON.stringify(body.ids.map((id) => ATTENDANCE_PREFIX + id));
      if (body.attended)
        await db.query(
          `insert into public.user_preferences (user_id, key, value, updated_at)
           select distinct auth.uid(), key, 'true'::jsonb, now()
           from jsonb_array_elements_text($1::jsonb) key
           on conflict (user_id, key) do update
           set value = excluded.value, updated_at = excluded.updated_at`,
          [keys]
        );
      else
        await db.query(
          `delete from public.user_preferences where user_id = auth.uid()
           and key in (select jsonb_array_elements_text($1::jsonb))`,
          [keys]
        );
    }
  },
  'GET /submissions': {
    run: ({ db }) =>
      db.json(`select * from public.submissions where status = 'pending' order by created_at desc`)
  },
  'POST /submissions': {
    run: async ({ db, user, body }) => {
      requireValue(
        Array.isArray(body) && body.length > 0 && body.every((row) => isSiteImage(row?.image_url)),
        'invalid submissions'
      );
      const { rows } = await db.query(
        `select distinct bromide_id from public.submissions
         where status = 'pending' and submitted_by = auth.uid()
           and bromide_id = any($1::text[]) and id <> all($2::text[])`,
        [body.map((row) => row.bromide_id), body.map((row) => row.id)]
      );
      const waiting = rows.map((row) => row.bromide_id);
      await db.insert(
        'submissions',
        body
          .filter((row) => !waiting.includes(row.bromide_id))
          .map((row) => ({
          ...pick(row, ['id', 'bromide_id', 'image_url', 'note', 'created_at']),
          status: 'pending',
          submitted_by: user.id,
          submitted_handle: user.handle ?? null
        })),
        { conflict: ['id'], ignore: true }
      );
      return { waiting };
    }
  },
  'PATCH /submissions/:id': {
    run: async ({ db, params, body }) => {
      requireValue(['approved', 'rejected'].includes(body?.status), 'invalid status');
      const updated = await db.update(
        'submissions',
        { id: params.id, status: 'pending' },
        { status: body.status }
      );
      return { updated: updated > 0 };
    }
  }
};

const matchers = Object.entries(routes).map(([key, route]) => {
  const [method, pattern] = key.split(' ');
  const names = [...pattern.matchAll(/:(\w+)/g)].map(([, name]) => name);
  return { ...route, method, names, regex: new RegExp(`^${pattern.replace(/:\w+/g, '([^/]+)')}$`) };
});

function matchRoute(method, path) {
  for (const route of matchers) {
    const match = route.method === method && path.match(route.regex);
    if (!match) continue;
    try {
      const params = Object.fromEntries(
        route.names.map((name, index) => [name, decodeURIComponent(match[index + 1])])
      );
      return { route, params };
    } catch {
      throw new HttpError(400, 'invalid path');
    }
  }
  return null;
}

async function readJson(request) {
  const text = await request.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid json');
  }
}

export function createApi({
  database,
  auth,
  dispatchUpdate,
  beforeLogin = async () => {},
  clearCache = async () => {},
  readOnly = () => false
}) {
  async function serveImage(url) {
    const path = imagePath(url.pathname);
    const image = path && (await readImage(database, path));
    if (!image) return new Response('Not Found', { status: 404 });
    return new Response(image.bytes, {
      headers: {
        'Content-Type': image.content_type,
        'Cache-Control': 'public, max-age=3600',
        'Netlify-CDN-Cache-Control': 'public, durable, max-age=86400',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  }

  async function runRpc(name, method, request, user) {
    const cacheable = method === 'GET' && Object.hasOwn(PUBLIC_RPC, name);
    if (!cacheable && !(method === 'POST' && USER_RPC.has(name)))
      throw new HttpError(404, 'not found');
    if (cacheable)
      return json(await PUBLIC_RPC[name].load(database), {
        headers: cacheUntilCleared(PUBLIC_RPC[name].cacheTag)
      });
    const current = await user();
    const args = (await readJson(request)) ?? {};
    const result = await database.asUser(current.id, (db) => db.rpc(name, args));
    if (RPC_CLEARS[name]) await clearCache(RPC_CLEARS[name]);
    return json(result);
  }

  async function currentProfile(session) {
    if (!session) return { profile: null };
    const row = await database.asUser(session.user.id, (db) =>
      db.first(
        'select handle, display_name, avatar_url, is_admin from public.profiles where id = auth.uid()'
      )
    );
    return {
      profile: {
        id: session.user.id,
        handle: row?.handle ?? session.user.handle ?? undefined,
        displayName: row?.display_name ?? session.user.name,
        avatarUrl: row?.avatar_url ?? session.user.image ?? undefined,
        isAdmin: Boolean(row?.is_admin)
      }
    };
  }

  async function requestUpdate(request, user) {
    const eventIds = (await readJson(request))?.eventIds;
    requireValue(
      eventIds === undefined ||
        (Array.isArray(eventIds) &&
          eventIds.length >= 1 &&
          eventIds.length <= 10 &&
          eventIds.every((id) => typeof id === 'string' && /^\d+$/.test(id))),
      'invalid update options'
    );
    await database.asUser(user.id, (db) => db.rpc('get_performance_automation_status'));
    await dispatchUpdate(eventIds ? { eventIds } : { force: true });
    return json({ dispatched: true }, { status: 202 });
  }

  async function handle(request, url, path, sessionHeaders) {
    const { method } = request;
    if (method !== 'GET') {
      if (request.headers.get('origin') !== url.origin)
        throw new HttpError(403, 'cross-origin request');
      if (readOnly()) throw new HttpError(503, 'maintenance');
    }
    const session = async () => {
      const result = await auth().api.getSession({ headers: request.headers, returnHeaders: true });
      for (const cookie of result.headers.getSetCookie()) sessionHeaders.push(cookie);
      return result.response;
    };
    const user = async () => {
      const current = await session();
      if (!current) throw new HttpError(401, 'login required');
      return current.user;
    };
    if (path.startsWith('/rpc/')) return runRpc(path.slice(5), method, request, user);
    if (method === 'GET' && path === '/me') return json(await currentProfile(await session()));
    if (method === 'POST' && path === '/performance-updates')
      return requestUpdate(request, await user());
    if (method === 'POST' && path === '/images') {
      const { id } = await user();
      const bytes = Buffer.from(await request.arrayBuffer());
      const saved = await saveImage(database, id, url.searchParams.get('bromideId'), bytes);
      if (!saved.url) throw new HttpError(saved.status, saved.message);
      return json({ url: saved.url }, { status: saved.status });
    }
    const match = matchRoute(method, path);
    if (!match) throw new HttpError(404, 'not found');
    const { route, params } = match;
    if (route.public)
      return json(await database.asVisitor((db) => route.run({ db, params, url })), {
        headers: route.cacheTag ? cacheUntilCleared(route.cacheTag) : {}
      });
    const current = await user();
    const body = await readJson(request);
    const result = await database.asUser(current.id, (db) =>
      route.run({ db, user: current, params, body, url })
    );
    if (route.clears) await clearCache(route.clears);
    return json(result);
  }

  return async function api(request) {
    const url = new URL(request.url);
    const cookies = [];
    let response;
    try {
      if (url.pathname.startsWith('/images/') && request.method === 'GET')
        return await serveImage(url);
      if (url.pathname.startsWith('/api/auth/')) {
        if (!isAuthRequest(request.method, url.pathname)) throw new HttpError(404, 'not found');
        if (readOnly()) throw new HttpError(503, 'maintenance');
        if (url.pathname === '/api/auth/callback/twitter') await beforeLogin();
        return await auth().handler(request);
      }
      response = await handle(request, url, url.pathname.replace(/^\/api/, ''), cookies);
    } catch (error) {
      const known = error instanceof HttpError ? error : databaseError(error);
      if (!known) console.error(`${request.method} ${url.pathname} failed`, error);
      response = json(
        { message: known?.message ?? 'server error' },
        { status: known?.status ?? 500 }
      );
    }
    for (const cookie of cookies) response.headers.append('Set-Cookie', cookie);
    return response;
  };
}
