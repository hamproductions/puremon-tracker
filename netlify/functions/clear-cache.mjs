import { CACHE_TAGS, purgeTags } from '../../server/cache.mjs';

export async function handler(event, context) {
  if (
    event.httpMethod !== 'POST' ||
    !process.env.PERFORMANCE_UPDATE_SECRET ||
    event.headers?.authorization !== `Bearer ${process.env.PERFORMANCE_UPDATE_SECRET}`
  )
    return { statusCode: 403, body: 'Forbidden' };
  let tags;
  try {
    ({ tags } = JSON.parse(event.body));
    if (!Array.isArray(tags) || !tags.length || tags.some((tag) => !CACHE_TAGS.includes(tag)))
      throw new Error('unknown tags');
  } catch {
    return { statusCode: 400, body: 'Invalid tags' };
  }
  try {
    await purgeTags(tags, {
      token: context?.clientContext?.custom?.purge_api_token ?? process.env.NETLIFY_PURGE_API_TOKEN,
      siteId: process.env.SITE_ID
    });
    return { statusCode: 200, body: 'Cleared' };
  } catch (error) {
    return { statusCode: 502, body: error.message };
  }
}
