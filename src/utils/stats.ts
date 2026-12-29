import type { Bromide, Catalog, Collection, Member, OwnershipMap } from '~/types';

export function memberMap(catalog: Catalog): Map<string, Member> {
  return new Map(catalog.members.map((m) => [m.id, m]));
}

export function collectionMap(catalog: Catalog): Map<string, Collection> {
  return new Map(catalog.collections.map((c) => [c.id, c]));
}

export function bromidesByCollection(
  catalog: Catalog,
  collectionId: string,
  size?: string | null
): Bromide[] {
  return catalog.bromides.filter(
    (b) => b.collectionId === collectionId && (size === undefined || b.size === size)
  );
}

export function activeSizeOf(collection: Collection, size?: string): string | null {
  const sizes = collection.sizes ?? [];
  if (sizes.length === 0) return null;
  return size && sizes.includes(size) ? size : sizes[0];
}

export interface MemberGrid {
  kind: 'member_grid';
  members: Member[];
  numbers: number[];
  sizes: string[];
  hasSizes: boolean;
  size: string | null;
  cell: (memberId: string, no: number) => Bromide | undefined;
}

export interface FlatGrid {
  kind: 'flat';
  sizes: string[];
  hasSizes: boolean;
  size: string | null;
  bromides: Bromide[];
}

export type CollectionGrid = MemberGrid | FlatGrid;

export function buildGrid(catalog: Catalog, collection: Collection, size?: string): CollectionGrid {
  const sizes = collection.sizes ?? [];
  const hasSizes = sizes.length > 0;
  const activeSize = activeSizeOf(collection, size);
  const inSize = bromidesByCollection(catalog, collection.id, activeSize);

  if (collection.kind !== 'member_grid') {
    const mm = memberMap(catalog);
    const order = (b: Bromide) => (b.memberId ? (mm.get(b.memberId)?.order ?? 900) : 1000);
    return {
      kind: 'flat',
      sizes,
      hasSizes,
      size: activeSize,
      bromides: inSize.sort((a, b) => order(a) - order(b) || a.no - b.no)
    };
  }
  const mm = memberMap(catalog);
  const members = collection.memberIds
    .map((id) => mm.get(id))
    .filter((m): m is Member => Boolean(m))
    .sort((a, b) => a.order - b.order);
  const numbers = [...collection.numbers].sort((a, b) => a - b);
  return {
    kind: 'member_grid',
    members,
    numbers,
    sizes,
    hasSizes,
    size: activeSize,
    cell: (memberId, no) =>
      inSize.find((b) => b.memberId === memberId && b.no === no && b.size === activeSize)
  };
}

export interface OwnStats {
  total: number;
  owned: number;
  missing: number;
  duplicates: number;
  percent: number;
}

export function bromideCount(
  ownership: OwnershipMap,
  bromide: Pick<Bromide, 'id' | 'legacyIds'>
): number {
  const direct = ownership[bromide.id];
  if (direct !== undefined) return direct;
  for (const id of bromide.legacyIds) {
    const count = ownership[id];
    if (count !== undefined) return count;
  }
  return 0;
}

function statsFor(bromides: Bromide[], ownership: OwnershipMap): OwnStats {
  let owned = 0;
  let duplicates = 0;
  for (const b of bromides) {
    const c = bromideCount(ownership, b);
    if (c >= 1) owned += 1;
    if (c >= 2) duplicates += c - 1;
  }
  const total = bromides.length;
  return {
    total,
    owned,
    missing: total - owned,
    duplicates,
    percent: percentOf(owned, total)
  };
}

export function collectionStats(
  catalog: Catalog,
  collectionId: string,
  ownership: OwnershipMap,
  size?: string | null
): OwnStats {
  return statsFor(bromidesByCollection(catalog, collectionId, size), ownership);
}

export interface MemberProgress {
  key: string;
  member: Member | null;
  total: number;
  owned: number;
  duplicates: number;
}

export function memberProgress(
  catalog: Catalog,
  collectionId: string,
  ownership: OwnershipMap
): MemberProgress[] {
  const parts = new Map<string, MemberProgress>();
  const members = memberMap(catalog);
  for (const bromide of bromidesByCollection(catalog, collectionId)) {
    const member = (bromide.memberId && members.get(bromide.memberId)) || null;
    const key = member?.id ?? 'group';
    const part = parts.get(key) ?? { key, member, total: 0, owned: 0, duplicates: 0 };
    const count = bromideCount(ownership, bromide);
    part.total += 1;
    if (count > 0) part.owned += 1;
    if (count > 1) part.duplicates += count - 1;
    parts.set(key, part);
  }
  return [...parts.values()].sort(
    (a, b) => (a.member?.order ?? Infinity) - (b.member?.order ?? Infinity)
  );
}

/** 100 only when nothing is missing. */
export const percentOf = (owned: number, total: number) =>
  total === 0 ? 0 : owned === total ? 100 : Math.min(99, Math.round((owned / total) * 100));

export function overallStats(catalog: Catalog, ownership: OwnershipMap): OwnStats {
  return statsFor(catalog.bromides, ownership);
}

export function missingBromides(
  catalog: Catalog,
  ownership: OwnershipMap,
  collectionId?: string
): Bromide[] {
  return catalog.bromides.filter(
    (b) => (!collectionId || b.collectionId === collectionId) && bromideCount(ownership, b) === 0
  );
}

export interface DuplicateEntry {
  bromide: Bromide;
  count: number;
}

export function duplicateBromides(
  catalog: Catalog,
  ownership: OwnershipMap,
  collectionId?: string
): DuplicateEntry[] {
  return catalog.bromides
    .filter((b) => !collectionId || b.collectionId === collectionId)
    .map((b) => ({ bromide: b, count: bromideCount(ownership, b) }))
    .filter((e) => e.count >= 2);
}

export function memberLabel(catalog: Catalog, memberId: string | null): string {
  if (!memberId) return '集合';
  return memberMap(catalog).get(memberId)?.name ?? memberId;
}

export function bromideLabel(catalog: Catalog, bromide: Bromide): string {
  const sizePart = bromide.size ? `${bromide.size} ` : '';
  return `${memberLabel(catalog, bromide.memberId)} ${sizePart}${slotLabel(bromide)}`;
}

export function memberColor(catalog: Catalog, memberId: string | null): string {
  if (!memberId) return '#FF5FA2';
  return memberMap(catalog).get(memberId)?.color ?? '#FF5FA2';
}

export function slotLabel(bromide: Pick<Bromide, 'no' | 'type' | 'label'>): string {
  return bromide.label ?? bromide.type ?? `No.${bromide.no}`;
}
