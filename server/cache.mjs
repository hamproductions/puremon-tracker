import { setTimeout as wait } from 'node:timers/promises';

const RETRY_DELAY = 3000;

export const CACHE_TAGS = ['setlists', 'upcoming', 'bromides', 'events'];

export function cacheUntilCleared(tag) {
  return {
    'Netlify-CDN-Cache-Control': 'public, durable, max-age=86400, stale-while-revalidate=604800',
    'Netlify-Cache-Tag': tag
  };
}

export async function purgeTags(tags, { token, siteId }) {
  if (!token) throw new Error('missing purge token');
  if (!siteId) throw new Error('missing site ID');
  const purge = () =>
    fetch('https://api.netlify.com/api/v1/purge', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_id: siteId, cache_tags: tags }),
      signal: AbortSignal.timeout(3000)
    });
  let response = await purge();
  if (response.status === 429) {
    await wait(RETRY_DELAY);
    response = await purge();
  }
  if (!response.ok) throw new Error(`purge returned HTTP ${response.status}`);
}
