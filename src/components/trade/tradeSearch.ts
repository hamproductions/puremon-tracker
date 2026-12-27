import type { Member } from '~/types';
import { xSearchUrl } from '~/utils/xSearch';

const DAY = 86_400_000;
const JAPAN = 9 * 3_600_000;
const SEARCH_DAYS = 14;
const GROUP_TAGS = '(#ピュアモン OR #ピュアリーモンスター OR #ピュアモン譲渡)';
const TRADE_WORDS = '(譲渡 OR 交換 OR #譲渡 OR #交換 OR #ピュアモン譲渡)';

export function tradeSearchUrl(
  { members, title }: { members: Pick<Member, 'name' | 'nickname'>[]; title?: string },
  now = Date.now()
) {
  const names = members.flatMap(({ name, nickname }) => [name, nickname]).filter(Boolean);
  const since = new Date(now + JAPAN - SEARCH_DAYS * DAY).toISOString().slice(0, 10);
  return xSearchUrl(
    [
      GROUP_TAGS,
      TRADE_WORDS,
      names.length ? `(${names.join(' OR ')})` : '',
      title ? `"${title}"` : '',
      `since:${since}`
    ]
      .filter(Boolean)
      .join(' ')
  );
}
