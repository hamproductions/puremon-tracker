import type { KeyboardEvent } from 'react';

export function countWithKeys(
  event: KeyboardEvent,
  count: number,
  onCount: (count: number) => void
) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === '+') onCount(count + 1);
  else if (event.key === '-' && count > 0) onCount(count - 1);
}
