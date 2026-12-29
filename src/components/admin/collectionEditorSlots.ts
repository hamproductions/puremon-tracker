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

/**
 * Gives every card the id it had, so that counts and pictures stay with it when its member or number changes.
 * An older id stays with the card that had it and never goes to the one that takes its place.
 */
export function buildSlotsFromItems(
  collectionId: string,
  items: BromideSpec[],
  previous: Collection | null
): BromideSpec[] {
  const before = previous ? buildBromides(previous) : [];
  const cardOf = new Map(before.map((b) => [b.id, b]));
  for (const b of before)
    for (const legacyId of b.legacyIds) if (!cardOf.has(legacyId)) cardOf.set(legacyId, b);
  const used = new Set(items.map((it) => it.slotId && cardOf.get(it.slotId)?.id));

  return items.map((it) => {
    const positionId = bromideId(collectionId, it.memberId, it.no, it.size ?? null, it.type);
    const named = it.slotId ? cardOf.get(it.slotId) : undefined;
    const placed = cardOf.get(positionId);
    const card = named ?? (placed && !used.has(placed.id) ? placed : undefined);
    const slotId = card?.id ?? newSlotId(collectionId);
    used.add(slotId);
    return {
      ...it,
      size: it.size ?? null,
      slotId,
      legacyIds: unique(card?.legacyIds ?? []).filter(
        (id) => id !== slotId && (cardOf.get(id)?.id ?? slotId) === slotId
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

export function orphanedBromides(previousBromides: Bromide[], nextSlots: BromideSpec[]) {
  const kept = new Set<string>();
  for (const slot of nextSlots) {
    if (slot.slotId) kept.add(slot.slotId);
    for (const id of slot.legacyIds ?? []) kept.add(id);
  }
  return previousBromides.filter((b) => !kept.has(b.id) && !b.legacyIds.some((id) => kept.has(id)));
}
