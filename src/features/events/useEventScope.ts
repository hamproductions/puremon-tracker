import { useLayoutEffect, useState } from 'react';
import type { EventScope } from './events';

const KEY = 'puremon:event-scope';
const toScope = (value: string | null): EventScope | undefined =>
  value === 'all' || value === 'live' || value === 'other' ? value : undefined;

function lastChoice() {
  try {
    return toScope(localStorage.getItem(KEY));
  } catch {
    return undefined;
  }
}

/** What the address asks for: a scope by name, or a live, which the list of the other events does not have. */
export function linkedScope(hash: string, current: EventScope): EventScope {
  const isLive = /^#(?:performance|entry|archive)-/.test(hash);
  return toScope(hash.slice(1)) ?? (isLive && current === 'other' ? 'all' : current);
}

/** All dates, lives only or the others only. The last choice stays; a link with #other or #live goes before it. */
export function useEventScope() {
  const [scope, setScope] = useState<EventScope>('all');

  useLayoutEffect(() => {
    const read = () => setScope((current) => linkedScope(window.location.hash, current));
    setScope(linkedScope(window.location.hash, lastChoice() ?? 'all'));
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const choose = (next: EventScope) => {
    setScope(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    if (toScope(window.location.hash.slice(1)))
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search
      );
  };
  return [scope, choose] as const;
}
