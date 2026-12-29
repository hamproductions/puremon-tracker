import { describe, expect, test } from 'bun:test';
import { buildBromides } from '~/data/catalog';
import type { BromideSpec, Collection } from '~/types';
import { bromideCount } from '~/utils/stats';
import { buildSlotsFromItems, loadItems } from './collectionEditorSlots';

const collection = (items: BromideSpec[]): Collection => ({
  id: 'c',
  title: 'Mixed',
  kind: 'mixed',
  memberIds: [],
  numbers: [],
  items,
  createdAt: '2026-01-01T00:00:00.000Z'
});
const plain = collection([
  { memberId: null, no: 1 },
  { memberId: 'momo', no: 1 },
  { memberId: 'momo', no: 2 }
]);
/** What the live site stores: generated ids, with the first place of the card as its older id. */
const stored: Collection = {
  ...plain,
  slots: [
    { slotId: 'c:slot:g', legacyIds: ['c:flat:1'], memberId: null, no: 1 },
    { slotId: 'c:slot:a', legacyIds: ['c:momo:1'], memberId: 'momo', no: 1 },
    { slotId: 'c:slot:b', legacyIds: ['c:momo:2'], memberId: 'momo', no: 2 }
  ]
};
const change = (before: Collection, edit: (items: BromideSpec[]) => BromideSpec[]): Collection => {
  const items = edit(loadItems(buildBromides(before)));
  return { ...before, items, slots: buildSlotsFromItems(before.id, items, before) };
};
/** The place of a card that is gone must not be handed out by a later save either. */
const savedAgain = (of: Collection) =>
  change(
    change(of, (items) => items),
    (items) => [...items, { memberId: 'arisa', no: 99 }]
  );
const counts = (of: Collection, own: Record<string, number>) =>
  Object.fromEntries(
    buildBromides(of).map((b) => [`${b.memberId ?? 'group'} ${b.no}`, bromideCount(own, b)])
  );
const setMember = (memberId: string) => (items: BromideSpec[]) =>
  items.map((it) => (it.memberId === null ? { ...it, memberId } : it));
const swapNumbers = (items: BromideSpec[]) =>
  items.map((it) => (it.memberId === 'momo' ? { ...it, no: 3 - it.no } : it));

describe.each([
  ['ids by place', plain],
  ['generated ids', stored]
])('counts stay with their card (%s)', (_, before) => {
  const [group, first] = buildBromides(before);

  test.each([
    ['its id', group.id],
    ['its first place', 'c:flat:1']
  ])('when its member is changed, saved under %s', (_name, key) => {
    const after = change(before, setMember('arisa'));
    expect(counts(after, { [key]: 2 })).toEqual({ 'arisa 1': 2, 'momo 1': 0, 'momo 2': 0 });
  });

  test('when a new card takes the place it had', () => {
    const after = change(change(before, setMember('arisa')), (items) => [
      ...items,
      { memberId: null, no: 1 }
    ]);
    expect(counts(savedAgain(after), { 'c:flat:1': 2 })).toMatchObject({
      'arisa 1': 2,
      'group 1': 0
    });
    const ids = buildBromides(after).map((b) => b.id);
    expect(new Set(ids).size).toBe(4);
    expect(counts(after, { 'c:flat:1': 2 })).toEqual({
      'arisa 1': 2,
      'momo 1': 0,
      'momo 2': 0,
      'group 1': 0
    });
  });

  test.each([
    ['its id', first.id],
    ['its first place', 'c:momo:1']
  ])('when two numbers are swapped, saved under %s', (_name, key) => {
    const after = change(before, swapNumbers);
    expect(counts(after, { [key]: 1 })).toEqual({ 'group 1': 0, 'momo 1': 0, 'momo 2': 1 });
    expect(counts(savedAgain(after), { [key]: 1 })).toMatchObject({ 'momo 1': 0, 'momo 2': 1 });
    const back = change(after, swapNumbers);
    expect(counts(back, { [key]: 1 })).toEqual({ 'group 1': 0, 'momo 1': 1, 'momo 2': 0 });
  });

  test('when it gets the number of a deleted card', () => {
    const after = change(before, (items) =>
      items
        .filter((it) => !(it.memberId === 'momo' && it.no === 2))
        .map((it) => (it.memberId === 'momo' ? { ...it, no: 2 } : it))
    );
    const own = { 'c:momo:1': 1, 'c:momo:2': 5 };
    expect(counts(after, own)).toEqual({ 'group 1': 0, 'momo 2': 1 });
    expect(counts(savedAgain(after), own)).toEqual({ 'group 1': 0, 'momo 2': 1, 'arisa 99': 0 });
  });

  test('when a card is added at the place of a deleted one', () => {
    const without = change(before, (items) => items.filter((it) => it.memberId !== null));
    const after = change(without, (items) => [...items, { memberId: null, no: 1 }]);
    expect(counts(savedAgain(after), { 'c:flat:1': 2 })).toMatchObject({ 'group 1': 0 });
  });
});
