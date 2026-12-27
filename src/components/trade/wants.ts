import type { Bromide, Catalog, OwnershipMap } from '~/types';
import { missingBromides } from '~/utils/stats';

export const ALL_MEMBERS = 'all';
export const OSHI_MEMBERS = 'oshi';
export const GROUP_PHOTOS = 'group';

export function matchesMember(bromide: Bromide, filter: string, oshi: string[]): boolean {
  if (filter === ALL_MEMBERS) return true;
  if (filter === OSHI_MEMBERS) return bromide.memberId !== null && oshi.includes(bromide.memberId);
  return (bromide.memberId ?? GROUP_PHOTOS) === filter;
}

export function missingOshi(
  catalog: Catalog,
  ownership: OwnershipMap,
  oshi: string[],
  collectionId?: string
): Bromide[] {
  return missingBromides(catalog, ownership, collectionId).filter((bromide) =>
    matchesMember(bromide, OSHI_MEMBERS, oshi)
  );
}
