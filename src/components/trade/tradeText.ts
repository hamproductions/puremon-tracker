import type { Bromide, Catalog, OwnershipMap, TradeListing } from '~/types';
import { bromideCount, collectionMap, memberMap, slotLabel } from '~/utils/stats';

export type TradeMethod = 'mail' | 'handover' | 'either';
export type TradeFormat = 'detail' | 'compact';

export interface TradeConditions {
  method: TradeMethod;
  mailNote: string;
  deadline: string;
  message: string;
  contact: string;
}

export interface GiveItem {
  bromide: Bromide;
  qty: number;
}

export interface TradeInput {
  catalog: Catalog;
  gives: GiveItem[];
  wants: Bromide[];
  conditions: TradeConditions;
}

export const DEFAULT_CONDITIONS: TradeConditions = {
  method: 'either',
  mailNote: '',
  deadline: '',
  message: '',
  contact: ''
};

/** Fills in who offers the trade and leaves everything that was written alone. */
export const withContact = (
  saved: TradeConditions | null | undefined,
  contact: string
): TradeConditions =>
  saved?.contact?.trim() ? saved : { ...DEFAULT_CONDITIONS, ...saved, contact };

export const TWEET_LIMIT = 280;

const HASHTAGS_DETAIL = '#ピュアリーモンスター #ピュアモン #譲渡';
const HASHTAGS_COMPACT = '#ピュアモン譲渡';

function methodLabel(method: TradeMethod, mailNote: string): string {
  const mail = mailNote.trim() ? `郵送（${mailNote.trim()}）` : '郵送';
  switch (method) {
    case 'mail':
      return mail;
    case 'handover':
      return '手渡し';
    default:
      return `${mail} / 手渡し`;
  }
}

function methodLabelCompact(method: TradeMethod, mailNote: string): string {
  const mail = mailNote.trim() ? `郵送(${mailNote.trim()})` : '郵送';
  switch (method) {
    case 'mail':
      return mail;
    case 'handover':
      return '手渡し';
    default:
      return `${mail}/手渡し`;
  }
}

function shortName(catalog: Catalog, b: Bromide): string {
  if (!b.memberId) return '集合';
  const m = memberMap(catalog).get(b.memberId);
  return m?.name ?? b.memberId;
}

function setTitle(catalog: Catalog, b: Bromide): string {
  return catalog.collections.find((c) => c.id === b.collectionId)?.title ?? '';
}

function spansMultipleSets(items: Bromide[]): boolean {
  return new Set(items.map((b) => b.collectionId)).size > 1;
}

function sizePart(b: Bromide): string {
  return b.size ? `${b.size} ` : '';
}

function cardLabel(catalog: Catalog, b: Bromide): string {
  return `${shortName(catalog, b)} ${sizePart(b)}${slotLabel(b)}`;
}

interface TextEntry {
  bromide: Bromide;
  suffix: string;
}

interface MemberGroup {
  key: string;
  name: string;
  memberId: string | null;
  size: string | null;
  parts: string[];
}

function groupByMember(catalog: Catalog, entries: TextEntry[]): MemberGroup[] {
  const order = new Map<string, number>();
  catalog.members.forEach((m, i) => order.set(m.id, i));
  const sizes = collectionMap(catalog).get(entries[0]?.bromide.collectionId)?.sizes ?? [];
  const groups = new Map<string, MemberGroup>();
  for (const { bromide, suffix } of entries) {
    const key = `${bromide.memberId ?? '__group__'}:${bromide.size ?? ''}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: shortName(catalog, bromide),
        memberId: bromide.memberId,
        size: bromide.size,
        parts: []
      });
    }
    groups.get(key)!.parts.push(`${bromide.label ?? bromide.type ?? bromide.no}${suffix}`);
  }
  return [...groups.values()].sort((a, b) => {
    const oa = a.memberId ? (order.get(a.memberId) ?? Infinity) : Infinity;
    const ob = b.memberId ? (order.get(b.memberId) ?? Infinity) : Infinity;
    if (oa !== ob) return oa - ob;
    return sizes.indexOf(a.size ?? '') - sizes.indexOf(b.size ?? '');
  });
}

function nameWithSize({ name, size }: MemberGroup): string {
  return size ? `${name}(${size})` : name;
}

function groupBySet(entries: TextEntry[]): TextEntry[][] {
  const sets = new Map<string, TextEntry[]>();
  for (const entry of entries) {
    const id = entry.bromide.collectionId;
    sets.set(id, [...(sets.get(id) ?? []), entry]);
  }
  return [...sets.values()];
}

function giveEntries(gives: GiveItem[]): TextEntry[] {
  return gives.map(({ bromide, qty }) => ({ bromide, suffix: qty > 1 ? `×${qty}` : '' }));
}

function wantEntries(wants: Bromide[]): TextEntry[] {
  return wants.map((bromide) => ({ bromide, suffix: '' }));
}

function compactSide(catalog: Catalog, entries: TextEntry[], withSet: boolean): string {
  return groupBySet(entries)
    .map((set) => {
      const members = groupByMember(catalog, set)
        .map((g) => `${nameWithSize(g)}${g.parts.join(',')}`)
        .join(' ');
      return withSet ? `《${setTitle(catalog, set[0].bromide)}》${members}` : members;
    })
    .join(' ');
}

function detailSide(catalog: Catalog, entries: TextEntry[], withSet: boolean): string[] {
  return groupBySet(entries).flatMap((set) => {
    const members = new Map<string, string[]>();
    for (const { name, size, parts } of groupByMember(catalog, set)) {
      const cards = [size, parts.join(',')].filter(Boolean).join(' ');
      members.set(name, [...(members.get(name) ?? []), cards]);
    }
    return [
      ...(withSet ? [`《${setTitle(catalog, set[0].bromide)}》`] : []),
      ...[...members].map(([name, sizes]) => `${name} ${sizes.join(' / ')}`)
    ];
  });
}

export function buildDetailText(input: TradeInput): string {
  const { catalog, gives, wants, conditions } = input;
  const cards = [...gives.map((g) => g.bromide), ...wants];
  const withSet = spansMultipleSets(cards);
  const lines: string[] = ['【ピュアリーモンスター ブロマイド 譲渡】'];
  if (cards.length > 0 && !withSet) lines.push(setTitle(catalog, cards[0]));

  if (gives.length > 0) {
    lines.push('譲：', ...detailSide(catalog, giveEntries(gives), withSet));
  }
  if (wants.length > 0) {
    lines.push('求：', ...detailSide(catalog, wantEntries(wants), withSet));
  }

  lines.push(`方法：${methodLabel(conditions.method, conditions.mailNote)}`);

  if (conditions.deadline.trim()) {
    lines.push(`〆切：${conditions.deadline.trim()}`);
  }
  if (conditions.message.trim()) {
    lines.push(conditions.message.trim());
  }

  const contact = conditions.contact.trim();
  lines.push(contact ? `${contact}まで💌` : 'DMまでお願いします💌');
  lines.push(HASHTAGS_DETAIL);

  return lines.join('\n');
}

export function buildCompactText(input: TradeInput): string {
  const { catalog, gives, wants, conditions } = input;
  const cards = [...gives.map((g) => g.bromide), ...wants];
  const withSet = spansMultipleSets(cards);
  const segments: string[] = ['【ピュアモン ブロマイド】'];
  if (cards.length > 0 && !withSet) segments.push(setTitle(catalog, cards[0]));

  if (gives.length > 0) {
    segments.push(`譲)${compactSide(catalog, giveEntries(gives), withSet)}`);
  }
  if (wants.length > 0) {
    segments.push(`求)${compactSide(catalog, wantEntries(wants), withSet)}`);
  }

  segments.push(methodLabelCompact(conditions.method, conditions.mailNote));

  if (conditions.deadline.trim()) {
    segments.push(`〆${conditions.deadline.trim()}`);
  }
  if (conditions.message.trim()) {
    segments.push(conditions.message.trim());
  }

  const contact = conditions.contact.trim();
  segments.push(contact ? `${contact}までDM` : 'DMください');

  return `${segments.join(' ')} ${HASHTAGS_COMPACT}`;
}

export function currentTrade(
  catalog: Catalog,
  draft: Pick<TradeListing, 'gives' | 'wants'>,
  ownership: OwnershipMap
): Pick<TradeInput, 'gives' | 'wants'> {
  const byId = new Map(catalog.bromides.map((b) => [b.id, b]));
  const cards = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((b): b is Bromide => Boolean(b));
  return {
    gives: cards(draft.gives)
      .map((bromide) => ({ bromide, qty: bromideCount(ownership, bromide) - 1 }))
      .filter(({ qty }) => qty > 0),
    wants: cards(draft.wants).filter((bromide) => bromideCount(ownership, bromide) === 0)
  };
}

export function buildTradeText(input: TradeInput, format: TradeFormat): string {
  return format === 'compact' ? buildCompactText(input) : buildDetailText(input);
}

export function buildMissingListText(
  catalog: Catalog,
  collectionId: string,
  wants: Bromide[]
): string {
  const title =
    catalog.collections.find((collection) => collection.id === collectionId)?.title ?? '';
  const numbered = wants.every((b) => (b.label ?? b.type ?? String(b.no)) === String(b.no));
  const lines = numbered
    ? groupByMember(
        catalog,
        wants.map((bromide) => ({ bromide, suffix: '' }))
      ).map((g) => `${nameWithSize(g)} ${g.parts.join(',')}`)
    : wants.map((b) => cardLabel(catalog, b));
  return [title, wants.length ? '求：' : '不足なし', ...lines].join('\n');
}
