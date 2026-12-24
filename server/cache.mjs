import { setTimeout as wait } from 'node:timers/promises';

const RETRY_DELAY = 3000;

export function cacheUntilCleared(tag) {
  return {
    'Netlify-CDN-Cache-Control': 'public, durable, max-age=86400, stale-while-revalidate=604800',
    'Netlify-Cache-Tag': tag
  };
}

export async function clearCache(tags, context) {
  const token =
    context?.clientContext?.custom?.purge_api_token ?? process.env.NETLIFY_PURGE_API_TOKEN;
  const purge = () =>
    fetch('https://api.netlify.com/api/v1/purge', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_id: process.env.SITE_ID, cache_tags: tags }),
      signal: AbortSignal.timeout(5000)
    });
  try {
    if (!token || !process.env.SITE_ID) throw new Error('missing purge token or site ID');
    let response = await purge();
    if (response.status === 429) {
      await wait(RETRY_DELAY);
      response = await purge();
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    console.log(`Cache cleared: ${tags.join(', ')}`);
  } catch (error) {
    console.error(`Cache not cleared: ${tags.join(', ')}`, error);
  }
}
