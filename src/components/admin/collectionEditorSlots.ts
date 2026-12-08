import { bromideId, buildBromides, collectionSizes } from '~/data/catalog';
import type { Bromide, BromideSpec, Collection } from '~/types';

export const GROUP_VALUE = '__group__';

function newSlotId(collectionId: string): string {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${collectionId}:slot:${id}`;
}

export function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export function slugify(title: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'collection';
}

export function buildStableSlots(
  collection: Collection,
  previous: Collection | null,
  aspect?: number
): BromideSpec[] {
  const previousByLegacy = new Map<string, { id: string; legacyIds: string[] }>();
  if (previous) {
    for (const b of buildBromides(previous)) {
      previousByLegacy.set(b.id, { id: b.id, legacyIds: b.legacyIds });
      for (const legacyId of b.legacyIds) previousByLegacy.set(legacyId, b);
    }
  }

  const specs: BromideSpec[] =
    collection.kind === 'mixed'
      ? collectionSizes(collection).flatMap((size) =>
          (collection.items ?? []).map((it) => ({ ...it, size }))
        )
      : collectionSizes(collection).flatMap((size) =>
          (collection.kind === 'flat' ? [null] : collection.memberIds).flatMap((memberId) =>
            collection.numbers.map((no) => ({ memberId, size, no, aspect }))
          )
        );

  return specs.map((spec) => {
    const legacyId = bromideId(collection.id, spec.memberId, spec.no, spec.size ?? null, spec.type);
    const previousSlot = previousByLegacy.get(legacyId);
    const slotId = previousSlot?.id ?? newSlotId(collection.id);
    return {
      ...spec,
      slotId,
      legacyIds: unique([legacyId, ...(previousSlot?.legacyIds ?? [])]).filter(
        (id) => id !== slotId
      )
    };
  });
}

export function buildSlotsFromItems(
  collectionId: string,
  items: BromideSpec[],
  previous: Collection | null
): BromideSpec[] {
  const previousByLegacy = new Map<string, { id: string; legacyIds: string[] }>();
  if (previous) {
    for (const b of buildBromides(previous)) {
      previousByLegacy.set(b.id, { id: b.id, legacyIds: b.legacyIds });
      for (const legacyId of b.legacyIds) previousByLegacy.set(legacyId, b);
    }
  }

  return items.map((it) => {
    const legacyId = bromideId(collectionId, it.memberId, it.no, it.size ?? null, it.type);
    const previousSlot =
      (it.slotId ? previousByLegacy.get(it.slotId) : undefined) ?? previousByLegacy.get(legacyId);
    const slotId = previousSlot?.id ?? newSlotId(collectionId);
    return {
      ...it,
      size: it.size ?? null,
      slotId,
      legacyIds: unique([legacyId, ...(previousSlot?.legacyIds ?? [])]).filter(
        (id) => id !== slotId
      )
    };
  });
}

export function loadItems(bromides: Bromide[]): BromideSpec[] {
  const seen = new Set<string>();
  const items: BromideSpec[] = [];
  for (const b of bromides) {
    const key = b.id;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      slotId: b.id,
      legacyIds: b.legacyIds,
      memberId: b.memberId,
      no: b.no,
      size: b.size ?? null,
      type: b.type,
      label: b.label,
      aspect: b.aspect
    });
  }
  return items;
}

export function orphanedImageCount(previousBromides: Bromide[], nextSlots: BromideSpec[]): number {
  const kept = new Set<string>();
  for (const slot of nextSlots) {
    if (slot.slotId) kept.add(slot.slotId);
    for (const id of slot.legacyIds ?? []) kept.add(id);
  }
  return previousBromides.filter(
    (b) => b.imageUrl && !kept.has(b.id) && !b.legacyIds.some((id) => kept.has(id))
  ).length;
}
