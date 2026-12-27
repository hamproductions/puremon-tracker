const KEY = 'puremon:login-return';
const REFUSED_BY_LOGIN = /^\/\/|\\|^[^?]*%(?:2f|5c)/i;
const LOGIN_TIME = 15 * 60_000;

type Place = Pick<Location, 'pathname' | 'search' | 'hash'>;

export function rememberLoginReturn({ pathname, search, hash }: Place, storage?: Storage) {
  const page = `${pathname}${search}`;
  try {
    const session = storage ?? sessionStorage;
    if (hash) session.setItem(KEY, JSON.stringify({ pathname, hash, savedAt: Date.now() }));
    else session.removeItem(KEY);
  } catch {}
  return REFUSED_BY_LOGIN.test(page) ? '/' : page;
}

export function takeLoginReturnHash(
  { pathname, hash }: Place,
  storage?: Storage,
  now = Date.now()
) {
  try {
    const session = storage ?? sessionStorage;
    const saved = JSON.parse(session.getItem(KEY) ?? 'null') as
      | (Place & { savedAt: number })
      | null;
    session.removeItem(KEY);
    const fresh = saved && now - saved.savedAt < LOGIN_TIME;
    return fresh && !hash && saved.pathname === pathname && saved.hash.startsWith('#')
      ? saved.hash
      : '';
  } catch {
    return '';
  }
}
