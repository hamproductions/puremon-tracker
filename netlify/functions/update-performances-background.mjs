import { runAutomaticUpdate } from '../../scripts/performances/automation.mjs';
import { clearCache } from '../../scripts/performances/dispatch.mjs';

export async function handler(event) {
  if (
    event.httpMethod !== 'POST' ||
    !process.env.PERFORMANCE_UPDATE_SECRET ||
    event.headers?.authorization !== `Bearer ${process.env.PERFORMANCE_UPDATE_SECRET}`
  ) {
    return { statusCode: 403, body: 'Forbidden' };
  }
  if (process.env.API_READ_ONLY === 'true') return { statusCode: 200, body: 'Paused' };
  let options;
  try {
    options = event.body ? JSON.parse(event.body) : {};
    if (
      !options ||
      typeof options !== 'object' ||
      Array.isArray(options) ||
      Object.keys(options).some((key) => key !== 'eventIds' && key !== 'force') ||
      (options.force !== undefined && typeof options.force !== 'boolean') ||
      (options.eventIds !== undefined &&
        (!Array.isArray(options.eventIds) ||
          options.eventIds.length > 10 ||
          options.eventIds.some((id) => typeof id !== 'string' || !/^\d+$/.test(id))))
    )
      throw new Error('Invalid update options');
  } catch {
    return { statusCode: 400, body: 'Invalid update options' };
  }
  const changed = new Set(['upcoming']);
  const result = await runAutomaticUpdate({
    ...options,
    onPublish: () => changed.add('setlists'),
    onEvents: () => changed.add('events')
  }).finally(() => clearCache([...changed]));
  console.log(JSON.stringify(result));
  return { statusCode: 200, body: JSON.stringify(result) };
}
