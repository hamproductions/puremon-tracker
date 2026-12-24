const PRODUCT_KEYS = [
  'puremon:admin',
  'puremon:collections',
  'puremon:deleted-collections',
  'puremon:e2e-profile',
  'puremon:images',
  'puremon:members',
  'puremon:remote-catalog',
  'puremon:submissions'
];

export function clearProductLocalState() {
  if (typeof window === 'undefined') return;
  const legacySessions = Object.keys(window.localStorage).filter((key) =>
    /^sb-[a-z0-9]+-auth-token/.test(key)
  );
  for (const key of [...PRODUCT_KEYS, ...legacySessions]) window.localStorage.removeItem(key);
}

export function clearAnonymousOwnershipState() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('puremon:ownership');
}
