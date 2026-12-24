import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';

const LIVE = 'https://purelymonster-bromide.netlify.app';
const PORT = Number(process.env.PORT ?? 4330);
const API_PORT = PORT + 1;

const catalog = await (await fetch(`${LIVE}/api/catalog`)).json();
const store = { ownership: new Map(), oshi: new Set(), preferences: new Map() };
const control = { user: 'fan', delay: 0, fail: 0 };
const writes = [];

function sampleOwnership() {
  const entries = catalog.collections
    .flatMap((collection) => collection.slots ?? [])
    .filter((slot, index) => slot.slotId && index % 3 === 0)
    .map((slot, index) => [slot.slotId, index % 7 === 0 ? 2 : 1]);
  return new Map(entries);
}

function applyControl(params) {
  if (params.has('user')) control.user = params.get('user');
  if (params.has('delay')) control.delay = Number(params.get('delay'));
  if (params.has('fail')) control.fail = Number(params.get('fail'));
  if (params.has('reset')) {
    store.ownership = params.get('reset') === 'empty' ? new Map() : sampleOwnership();
    store.oshi.clear();
    store.preferences.clear();
    writes.length = 0;
  }
  return { ...control, ownership: Object.fromEntries(store.ownership), writes };
}

async function readBody(request) {
  let text = '';
  for await (const chunk of request) text += chunk;
  return text ? JSON.parse(text) : null;
}

async function personal(method, resource, id, body) {
  if (method !== 'GET') {
    if (control.fail > 0) {
      control.fail -= 1;
      return [500, { message: 'server error' }];
    }
    writes.push([method, resource, id, body]);
  }
  if (resource === 'ownership') {
    if (method === 'GET')
      return [200, [...store.ownership].map(([bromide_id, count]) => ({ bromide_id, count }))];
    if (!id) store.ownership = new Map(Object.entries(body));
    else if (body.count > 0) store.ownership.set(id, body.count);
    else store.ownership.delete(id);
  } else if (resource === 'oshi') {
    if (method === 'GET') return [200, [...store.oshi]];
    if (method === 'PUT') store.oshi.add(id);
    else store.oshi.delete(id);
  } else if (resource === 'preferences') {
    if (method === 'GET')
      return [200, store.preferences.has(id) ? { value: store.preferences.get(id) } : null];
    store.preferences.set(id, body.value);
  } else return [200, []];
  return [200, null];
}

async function respond(request) {
  const url = new URL(request.url, LIVE);
  const [, , area, resource, id] = url.pathname.split('/').map(decodeURIComponent);
  if (area === 'preview') return [200, applyControl(url.searchParams)];
  if (area === 'catalog') return [200, catalog];
  if (area === 'me' && !resource)
    return [
      200,
      {
        profile: control.user
          ? { id: 'preview', handle: 'preview', isAdmin: control.user === 'admin' }
          : null
      }
    ];
  if (area !== 'me') return [200, []];
  if (!control.user) return [401, { message: 'login required' }];
  const body = await readBody(request);
  await new Promise((resolve) => setTimeout(resolve, control.delay));
  return personal(request.method, resource, id, body);
}

applyControl(new URLSearchParams('reset=1'));
createHttpServer(async (request, response) => {
  if (request.url.startsWith('/images/') || request.url.startsWith('/api/rpc/')) {
    const live = await fetch(LIVE + request.url);
    response.writeHead(live.status, { 'Content-Type': live.headers.get('content-type') ?? '' });
    response.end(Buffer.from(await live.arrayBuffer()));
    return;
  }
  const [status, value] = await respond(request);
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
}).listen(API_PORT, '127.0.0.1');

process.env.PUBLIC_ENV__API_BASE = '/api';
const proxy = `http://127.0.0.1:${API_PORT}`;
const server = await createServer({
  server: {
    port: PORT,
    host: '127.0.0.1',
    strictPort: true,
    hmr: false,
    proxy: { '/api': proxy, '/images': proxy }
  }
});
await server.listen();
console.log(`Preview with live catalogue and fake account: http://127.0.0.1:${PORT}`);
