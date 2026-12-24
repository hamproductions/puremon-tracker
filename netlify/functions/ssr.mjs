import '../../dist/server/entry.mjs';
import { renderPage } from 'vike/server';
import { loadPerformanceCatalog } from '../../server/catalog.mjs';

const PAGE_CACHE = 'public, durable, max-age=60, stale-while-revalidate=86400';

export async function handler(event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
    return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: '' };
  }
  const url = new URL(event.rawUrl ?? event.path, 'https://purelymonster-bromide.netlify.app');
  if (url.pathname === '/performances/catalog.json') {
    try {
      const catalog = await loadPerformanceCatalog();
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: event.httpMethod === 'HEAD' ? '' : JSON.stringify(catalog)
      };
    } catch (error) {
      console.error('Performance catalog failed', error);
      return { statusCode: 503, body: 'Performance data is temporarily unavailable.' };
    }
  }
  const pageContext = await renderPage({
    urlOriginal: url.href,
    headersOriginal: event.headers ?? {},
    loadPerformanceCatalog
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
