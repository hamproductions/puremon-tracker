import { runAutomaticUpdate } from '../../scripts/performances/automation.mjs';

export async function handler(event) {
  if (
    event.httpMethod !== 'POST' ||
    !process.env.PERFORMANCE_UPDATE_SECRET ||
    event.headers?.authorization !== `Bearer ${process.env.PERFORMANCE_UPDATE_SECRET}`
  ) {
    return { statusCode: 403, body: 'Forbidden' };
  }
  const result = await runAutomaticUpdate();
  console.log(JSON.stringify(result));
  return { statusCode: 200, body: JSON.stringify(result) };
}
