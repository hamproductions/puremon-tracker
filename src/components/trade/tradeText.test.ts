import { describe, expect, test } from 'bun:test';
import type { Catalog } from '~/types';
import { DEFAULT_CONDITIONS, buildTradeText, currentTrade, withContact } from './tradeText';
import { matchesMember, missingOshi } from './wants';

test('a saved trade offers only spares and asks only for missing cards', () => {
  const catalog = {
    bromides: ['spare', 'last', 'gone', 'missing', 'arrived', 'renamed'].map((id) => ({
      id,
      legacyIds: [`old-${id}`]
    }))
  } as Catalog;
  const { gives, wants } = currentTrade(
    catalog,
    { gives: ['spare', 'last', 'gone', 'renamed'], wants: ['missing', 'arrived'] },
    { spare: 3, last: 1, arrived: 1, 'old-renamed': 2 }
  );
  expect(gives.map(({ bromide, qty }) => [bromide.id, qty])).toEqual([
    ['spare', 2],
    ['renamed', 1]
  ]);
  expect(wants.map(({ id }) => id)).toEqual(['missing']);
});

const card = (collectionId: string, memberId: string | null, size: string, no: number) => ({
  id: `${collectionId}:${memberId}:${size}:${no}`,
  legacyIds: [],
  collectionId,
  memberId,
  size,
  no
});
const xmas = [
  card('xmas', 'rina', '2L', 1),
  card('xmas', 'rina', 'L', 2),
  card('xmas', 'rina', 'L', 3),
  card('xmas', 'momo', 'L', 7),
  card('xmas', null, 'L', 1)
];
const summer = card('summer', 'momo', 'L', 4);
const tradeCatalog = {
  members: [
    { id: 'momo', name: '菅原もも' },
    { id: 'rina', name: '勝野里奈' }
  ],
  collections: [
    { id: 'xmas', title: 'クリスマス2026', sizes: ['L', '2L'] },
    { id: 'summer', title: '夏服', sizes: ['L'] }
  ],
  bromides: [...xmas, summer]
} as unknown as Catalog;
const cards = tradeCatalog.bromides;

test('the trade text names the collection and gives each member one line', () => {
  const input = {
    catalog: tradeCatalog,
    gives: [{ bromide: cards[3], qty: 2 }],
    wants: cards.slice(0, 3),
    conditions: DEFAULT_CONDITIONS
  };
  expect(buildTradeText(input, 'detail').split('\n').slice(0, 6)).toEqual([
    '【ピュアリーモンスター ブロマイド 譲渡】',
    'クリスマス2026',
    '譲：',
    '菅原もも L 7×2',
    '求：',
    '勝野里奈 L 2,3 / 2L 1'
  ]);
  expect(buildTradeText(input, 'compact')).toContain(
    'クリスマス2026 譲)菅原もも(L)7×2 求)勝野里奈(L)2,3 勝野里奈(2L)1'
  );
});

test('the trade text separates cards of different collections', () => {
  const input = {
    catalog: tradeCatalog,
    gives: [{ bromide: summer as never, qty: 1 }],
    wants: [cards[4], cards[5]],
    conditions: DEFAULT_CONDITIONS
  };
  expect(buildTradeText(input, 'detail').split('\n').slice(1, 8)).toEqual([
    '譲：',
    '《夏服》',
    '菅原もも L 4',
    '求：',
    '《クリスマス2026》',
    '集合 L 1',
    '《夏服》'
  ]);
  expect(buildTradeText(input, 'compact')).toContain(
    '譲)《夏服》菅原もも(L)4 求)《クリスマス2026》'
  );
});

test('wanted cards can be limited to one member, the favourites or group photos', () => {
  const ids = (filter: string) =>
    cards.filter((bromide) => matchesMember(bromide, filter, ['rina'])).length;
  expect([ids('all'), ids('oshi'), ids('momo'), ids('group')]).toEqual([6, 3, 2, 1]);
  const missing = missingOshi(tradeCatalog, { [cards[1].id]: 1 }, ['momo', 'rina'], 'xmas');
  expect(missing.map(({ id }) => id)).toEqual([cards[0].id, cards[2].id, cards[3].id]);
});

describe('withContact', () => {
  const written = { ...DEFAULT_CONDITIONS, method: 'mail' as const, deadline: '1/5' };

  test('adds the contact and keeps the terms that were written', () => {
    expect(withContact(written, '@fan')).toEqual({ ...written, contact: '@fan' });
    expect(withContact(null, '@fan')).toEqual({ ...DEFAULT_CONDITIONS, contact: '@fan' });
  });

  test('never replaces a contact', () => {
    const own = { ...written, contact: '@other' };
    expect(withContact(own, '@fan')).toBe(own);
  });
});
