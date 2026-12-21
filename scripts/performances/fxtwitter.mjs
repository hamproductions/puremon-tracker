const base = 'https://api.fxtwitter.com/2';
const userAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function toProviderTweet(status) {
  return {
    id: String(status.id),
    text: status.text,
    createdAt: new Date(status.created_timestamp * 1000).toISOString(),
    author: { id: String(status.author?.id ?? '') },
    isRetweet: Boolean(status.reposted_by),
    inReplyToId: status.replying_to?.status ?? null,
    quoted_tweet: status.quote ? { id: String(status.quote.id) } : null,
    extendedEntities: {
      media: (status.media?.photos ?? []).map((photo) => ({
        type: 'photo',
        media_url_https: photo.url.split('?')[0]
      }))
    }
  };
}

export function createFxTwitter({ fetchImpl = fetch, attempts = 4, delayMs = 1500 } = {}) {
  const get = async (path) => {
    let status = 0;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const response = await fetchImpl(`${base}${path}`, {
        headers: { 'user-agent': userAgent },
        signal: AbortSignal.timeout(25000)
      });
      status = response.status;
      if (response.ok) return response.json();
      if (status !== 404 && status !== 429 && status < 500) break;
      if (attempt < attempts) await pause(delayMs * attempt);
    }
    throw new Error(`FxTwitter ${path.split('?')[0]} returned HTTP ${status}`);
  };
  return {
    async timeline(userId, sinceMs, maxPages = 15) {
      const tweets = [];
      let cursor = '';
      for (let page = 0; page < maxPages; page++) {
        const data = await get(
          `/profile/id:${encodeURIComponent(userId)}/statuses?count=20&with_replies=1${
            cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
          }`
        );
        const results = data.results ?? [];
        tweets.push(...results.map(toProviderTweet));
        cursor = data.cursor?.bottom ?? '';
        const own = results.filter((status) => !status.reposted_by);
        if (!cursor || !results.length) return { tweets, complete: true };
        if (own.length && Math.min(...own.map((s) => s.created_timestamp * 1000)) < sinceMs)
          return { tweets, complete: true };
      }
      return { tweets, complete: false };
    },
    async statuses(ids) {
      const tweets = [];
      for (const id of ids) {
        const data = await get(`/status/${encodeURIComponent(id)}`).catch(() => null);
        if (data?.status) tweets.push(toProviderTweet(data.status));
      }
      return tweets;
    }
  };
}
