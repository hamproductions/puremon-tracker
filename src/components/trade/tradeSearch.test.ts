import { expect, test } from 'bun:test';
import { tradeSearchUrl } from './tradeSearch';

const query = (...options: Parameters<typeof tradeSearchUrl>) =>
  new URL(tradeSearchUrl(...options)).searchParams.get('q');
const now = Date.parse('2026-12-27T15:30:00Z');

test('the search covers the tags of the trade texts and the last two weeks in Japan', () => {
  expect(query({ members: [] }, now)).toBe(
    '(#ピュアモン OR #ピュアリーモンスター OR #ピュアモン譲渡) (譲渡 OR 交換 OR #譲渡 OR #交換 OR #ピュアモン譲渡) since:2026-12-14'
  );
});

test('a member is searched by name and nickname, a collection by its title', () => {
  const members = [
    { name: '勝野里奈', nickname: 'りなりー' },
    { name: '新メンバー', nickname: '' }
  ];
  expect(query({ members, title: 'クリスマス2026' }, now)).toContain(
    ' (勝野里奈 OR りなりー OR 新メンバー) "クリスマス2026" since:'
  );
});
