import type { Collection } from '~/types';

export function formatReleaseDate(date?: string): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  return `${m[1]}.${Number(m[2])}.${Number(m[3])}`;
}

export function kindLabel(kind: Collection['kind']): string {
  if (kind === 'member_grid') return 'メンバー × 番号';
  if (kind === 'mixed') return '自由リスト';
  return '番号のみ';
}

export function memberCountLabel(collection: Collection): string | null {
  if (collection.kind === 'flat') return null;
  if (collection.kind === 'mixed') {
    const ids = new Set(
      (collection.items ?? []).map((it) => it.memberId).filter((id): id is string => Boolean(id))
    );
    return ids.size > 0 ? `${ids.size}人分` : null;
  }
  return `${collection.memberIds.length}人分`;
}
