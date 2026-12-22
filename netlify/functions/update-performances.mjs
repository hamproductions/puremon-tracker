import { dispatchUpdate } from '../../scripts/performances/dispatch.mjs';

export const config = { schedule: '0 * * * *' };

export async function handler() {
  await dispatchUpdate();
  return { statusCode: 200, body: 'Dispatched' };
}
