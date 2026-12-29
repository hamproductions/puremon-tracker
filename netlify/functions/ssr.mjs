import '../../dist/server/entry.mjs';
import { renderPage } from 'vike/server';
import { cacheUntilCleared } from '../../server/cache.mjs';
import { loadPerformanceCatalog, loadPerformanceCatalogText } from '../../server/catalog.mjs';
import { ignoredSearchKeys } from '../../src/features/performances/searchState.ts';

const CACHED = cacheUntilCleared('setlists');

export async function handler(event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
    return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: '' };
  }
  const url = new URL(event.rawUrl ?? event.path, 'https://purelymonster-bromide.netlify.app');
  const ignored = ignoredSearchKeys(url);
  if (ignored.length) {
    for (const key of ignored) url.searchParams.delete(key);
    const page = await fetch(url, { signal: AbortSignal.timeout(9000) });
    return {
      statusCode: page.status,
      headers: { 'Content-Type': page.headers.get('content-type'), 'Cache-Control': 'no-store' },
      body: event.httpMethod === 'HEAD' ? '' : await page.text()
    };
  }
  if (url.pathname === '/performances/catalog.json') {
    try {
      const catalog = await loadPerformanceCatalogText();
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          ...(event.httpMethod === 'GET' ? CACHED : {})
        },
        body: event.httpMethod === 'HEAD' ? '' : catalog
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
  const missing =
    response.statusCode === 200 &&
    !url.pathname.endsWith('.json') &&
    Boolean(pageContext.data?.performanceMetadata?.missing);
  return {
    statusCode: missing ? 404 : response.statusCode,
    headers: {
      ...Object.fromEntries(response.headers),
      'Cache-Control': 'no-store',
      ...(event.httpMethod === 'GET' && response.statusCode === 200 ? CACHED : {})
    },
    body: event.httpMethod === 'HEAD' ? '' : await response.getBody()
  };
}
