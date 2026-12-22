import { createClient } from '@supabase/supabase-js';
import { dispatchUpdate } from '../../scripts/performances/dispatch.mjs';

async function isAdmin(authorization) {
  const url = process.env.PUBLIC_ENV__SUPABASE_URL;
  const anonKey = process.env.PUBLIC_ENV__SUPABASE_ANON_KEY;
  if (!url || !anonKey || !/^Bearer \S+$/.test(authorization ?? '')) return false;
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } }
  });
  const { error } = await client.rpc('get_performance_automation_status');
  return !error;
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: { Allow: 'POST' }, body: '' };
  if (!(await isAdmin(event.headers?.authorization))) return { statusCode: 403, body: 'Forbidden' };
  let eventIds;
  try {
    eventIds = JSON.parse(event.body || '{}').eventIds;
  } catch {
    return { statusCode: 400, body: 'Invalid update options' };
  }
  if (
    eventIds !== undefined &&
    (!Array.isArray(eventIds) ||
      eventIds.length < 1 ||
      eventIds.length > 10 ||
      eventIds.some((id) => typeof id !== 'string' || !/^\d+$/.test(id)))
  )
    return { statusCode: 400, body: 'Invalid update options' };
  await dispatchUpdate(eventIds ? { eventIds } : { force: true });
  return { statusCode: 202, body: 'Dispatched' };
}
