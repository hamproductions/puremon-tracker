import '../../dist/server/entry.mjs';
import { renderPage } from 'vike/server';

const PAGE_CACHE = 'public, durable, max-age=60, stale-while-revalidate=86400';

export async function handler(event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
    return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: '' };
  }
  const url = new URL(event.rawUrl ?? event.path, 'https://purelymonster-bromide.netlify.app');
  if (url.pathname === '/performances/catalog.json') {
    const supabaseUrl = process.env.PUBLIC_ENV__SUPABASE_URL;
    const anonKey = process.env.PUBLIC_ENV__SUPABASE_ANON_KEY;
    if (!supabaseUrl || !anonKey) {
      return { statusCode: 503, body: 'Performance data is temporarily unavailable.' };
    }
    const response = await fetch(new URL('/rest/v1/rpc/get_performance_catalog', supabaseUrl), {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json'
      },
      body: '{}',
      signal: AbortSignal.timeout(10_000)
    });
    return {
      statusCode: response.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: event.httpMethod === 'HEAD' ? '' : await response.text()
    };
  }
  const pageContext = await renderPage({
    urlOriginal: url.href,
    headersOriginal: event.headers ?? {}
  });
  const response = pageContext.httpResponse;
  if (!response) return { statusCode: 404, body: 'Not Found' };
  return {
    statusCode: response.statusCode,
    headers: {
      ...Object.fromEntries(response.headers),
      'Cache-Control': 'no-store',
      ...(event.httpMethod === 'GET' && response.statusCode === 200
        ? { 'Netlify-CDN-Cache-Control': PAGE_CACHE }
        : {})
    },
    body: event.httpMethod === 'HEAD' ? '' : await response.getBody()
  };
}
