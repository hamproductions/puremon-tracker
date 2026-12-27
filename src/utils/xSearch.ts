export const xSearchUrl = (query: string) =>
  `https://x.com/search?${new URLSearchParams({ q: query, f: 'live' }).toString()}`;
