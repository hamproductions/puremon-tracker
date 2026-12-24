async function callFunction(name, body) {
  if (!process.env.PERFORMANCE_UPDATE_SECRET) throw new Error('Update trigger is not configured');
  const response = await fetch(
    `https://purelymonster-bromide.netlify.app/.netlify/functions/${name}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.PERFORMANCE_UPDATE_SECRET}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    }
  );
  if (!response.ok) throw new Error(`${name} returned HTTP ${response.status}`);
}

export const dispatchUpdate = (options = {}) =>
  callFunction('update-performances-background', options);

export const clearCache = (tags) =>
  callFunction('clear-cache', { tags }).catch((error) =>
    console.error(`Cache not cleared: ${tags.join(', ')}`, error)
  );
