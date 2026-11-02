export const config = { schedule: '0 * * * *' };

export async function handler() {
  if (!process.env.PERFORMANCE_UPDATE_SECRET) throw new Error('Update trigger is not configured');
  const response = await fetch(
    'https://purelymonster-bromide.netlify.app/.netlify/functions/update-performances-background',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.PERFORMANCE_UPDATE_SECRET}` },
      signal: AbortSignal.timeout(20000)
    }
  );
  if (!response.ok) throw new Error(`Updater dispatch returned HTTP ${response.status}`);
  return { statusCode: 200, body: 'Dispatched' };
}
