import { expect, test } from 'bun:test';
import type { Catalog } from '~/types';
import { currentTrade } from './tradeText';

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
