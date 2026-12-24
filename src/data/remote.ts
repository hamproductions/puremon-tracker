import { api } from '~/lib/api';
import type { Collection, Member, OwnershipMap } from '~/types';

export interface RemoteCatalog {
  members: Member[];
  collections: Collection[];
  images: Record<string, string>;
}

interface CollectionRow {
  id: string;
  title: string;
  description: string | null;
  release_date: string | null;
  kind: Collection['kind'];
  member_ids: string[] | null;
  numbers: number[] | null;
  sizes: string[] | null;
  slots: Collection['slots'] | null;
  items: Collection['items'] | null;
  created_at: string;
}

interface MemberRow {
  id: string;
  name: string;
  name_kana: string;
  nickname: string;
  color: string;
  order: number;
  joined_on: string | null;
  left_on: string | null;
}

function toMember(r: MemberRow): Member {
  return {
    id: r.id,
    name: r.name,
    nameKana: r.name_kana,
    nickname: r.nickname,
    color: r.color,
    order: r.order,
    joinedOn: r.joined_on ?? undefined,
    leftOn: r.left_on ?? undefined
  };
}

function toCollection(r: CollectionRow): Collection {
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? undefined,
    releaseDate: r.release_date ?? undefined,
    kind: r.kind,
    memberIds: r.member_ids ?? [],
    numbers: r.numbers ?? [],
    sizes: r.sizes && r.sizes.length > 0 ? r.sizes : undefined,
    slots: r.slots ?? undefined,
    items: r.items ?? undefined,
    createdAt: r.created_at
  };
}

function fromCollection(c: Collection): CollectionRow {
  return {
    id: c.id,
    title: c.title,
    description: c.description ?? null,
    release_date: c.releaseDate ?? null,
    kind: c.kind,
    member_ids: c.memberIds,
    numbers: c.numbers,
    sizes: c.sizes ?? null,
    slots: c.slots ?? null,
    items: c.items ?? null,
    created_at: c.createdAt
  };
}

function fromMember(m: Member): MemberRow {
  return {
    id: m.id,
    name: m.name,
    name_kana: m.nameKana,
    nickname: m.nickname,
    color: m.color,
    order: m.order,
    joined_on: m.joinedOn ?? null,
    left_on: m.leftOn ?? null
  };
}

const segment = encodeURIComponent;

const CATALOG_VERSION_KEY = 'puremon:catalog-version';
const CDN_LIFETIME = 2 * 60_000;

export function refreshCatalogVersion() {
  try {
    localStorage.setItem(CATALOG_VERSION_KEY, String(Date.now()));
  } catch {}
}

function catalogVersion() {
  try {
    const version = Number(localStorage.getItem(CATALOG_VERSION_KEY));
    return Date.now() - version < CDN_LIFETIME ? `?v=${version}` : '';
  } catch {
    return '';
  }
}

export async function fetchRemoteCatalog(): Promise<RemoteCatalog> {
  const { members, collections, images } = await api<{
    members: MemberRow[];
    collections: CollectionRow[];
    images: { bromide_id: string; image_url: string }[];
  }>(`/catalog${catalogVersion()}`);
  return {
    members: members.map(toMember),
    collections: collections.map(toCollection),
    images: Object.fromEntries(images.map((row) => [row.bromide_id, row.image_url]))
  };
}

export function upsertCollectionRemote(collection: Collection): Promise<void> {
  return api(`/collections/${segment(collection.id)}`, {
    method: 'PUT',
    body: fromCollection(collection)
  });
}

export function deleteCollectionRemote(id: string): Promise<void> {
  return api(`/collections/${segment(id)}`, { method: 'DELETE' });
}

export function upsertMemberRemote(member: Member): Promise<void> {
  return api(`/members/${segment(member.id)}`, { method: 'PUT', body: fromMember(member) });
}

export function setBromideImagesRemote(images: Record<string, string | null>): Promise<void> {
  return api('/bromide-images', { method: 'PUT', body: { images } });
}

export async function fetchOwnershipRemote(): Promise<OwnershipMap> {
  const rows = await api<{ bromide_id: string; count: number }[]>('/me/ownership');
  return Object.fromEntries(
    rows.filter((row) => row.count > 0).map((row) => [row.bromide_id, row.count])
  );
}

export function setOwnershipRemote(bromideId: string, count: number): Promise<void> {
  return api(`/me/ownership/${segment(bromideId)}`, { method: 'PUT', body: { count } });
}

export function replaceOwnershipRemote(ownership: OwnershipMap): Promise<void> {
  return api('/me/ownership', { method: 'PUT', body: ownership });
}

export function fetchOshiRemote(): Promise<string[]> {
  return api<string[]>('/me/oshi');
}

export function setOshiRemote(memberId: string, selected: boolean): Promise<void> {
  return api(`/me/oshi/${segment(memberId)}`, { method: selected ? 'PUT' : 'DELETE' });
}

export async function fetchPreferenceRemote<T>(key: string): Promise<T | null> {
  const row = await api<{ value: T } | null>(`/me/preferences/${segment(key)}`);
  return row?.value ?? null;
}

export function setPreferenceRemote<T>(key: string, value: T): Promise<void> {
  return api(`/me/preferences/${segment(key)}`, { method: 'PUT', body: { value } });
}

export function fetchAttendanceRemote(): Promise<string[]> {
  return api<string[]>('/me/attendance');
}

export async function setAttendanceRemote(ids: string[], attended: boolean): Promise<void> {
  if (ids.length > 0) await api('/me/attendance', { method: 'PUT', body: { ids, attended } });
}
