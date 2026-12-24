import type { Bromide, Catalog, Collection, Member, OwnershipMap } from '~/types';
import { bromideCount, bromidesByCollection } from '~/utils/stats';

export interface SizeCards {
  size: string | null;
  cards: Bromide[];
}

export interface CardSection {
  key: string;
  title: string;
  member: Member | null;
  sizes: SizeCards[];
}

export function buildSections(catalog: Catalog, collection: Collection): CardSection[] {
  const cards = bromidesByCollection(catalog, collection.id).sort((a, b) => a.no - b.no);
  const known = new Set(catalog.members.map((member) => member.id));
  const sizes = [...new Set([...(collection.sizes ?? []), ...cards.map((card) => card.size)])];
  const section = (
    key: string,
    title: string,
    member: Member | null,
    own: (card: Bromide) => boolean
  ): CardSection => ({
    key,
    title,
    member,
    sizes: sizes
      .map((size) => ({ size, cards: cards.filter((card) => card.size === size && own(card)) }))
      .filter((group) => group.cards.length > 0)
  });
  return [
    ...[...catalog.members]
      .sort((a, b) => a.order - b.order)
      .map((member) =>
        section(member.id, member.name, member, (card) => card.memberId === member.id)
      ),
    section(
      'unknown',
      'その他',
      null,
      (card) => card.memberId !== null && !known.has(card.memberId)
    ),
    section('group', '集合写真', null, (card) => card.memberId === null)
  ].filter((group) => group.sizes.length > 0);
}

export function splitByOwnership(
  cards: Bromide[],
  grouping: OwnershipMap,
  ownership: OwnershipMap,
  missingOnly: boolean
) {
  const wasMissing = (card: Bromide) => bromideCount(grouping, card) === 0;
  if (missingOnly)
    return {
      missing: cards.filter((card) => wasMissing(card) || bromideCount(ownership, card) === 0),
      owned: []
    };
  return {
    missing: cards.filter(wasMissing),
    owned: cards.filter((card) => !wasMissing(card))
  };
}

export function ownedCount(cards: Bromide[], ownership: OwnershipMap) {
  return cards.filter((card) => bromideCount(ownership, card) > 0).length;
}
