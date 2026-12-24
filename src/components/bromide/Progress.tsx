import { HStack, styled } from 'styled-system/jsx';
import type { OwnStats } from '~/utils/stats';

export function StatLine({ stats }: { stats: OwnStats }) {
  return (
    <HStack
      alignItems="baseline"
      rowGap="0"
      columnGap="3"
      color="fg.muted"
      fontSize="sm"
      fontVariantNumeric="tabular-nums"
      flexWrap="wrap"
    >
      <span>
        <styled.strong color="fg.default" fontSize="2xl" fontWeight="900" lineHeight="1.2">
          {stats.owned}
        </styled.strong>
        /{stats.total}枚
      </span>
      <span>{stats.percent}%</span>
      {stats.missing > 0 ? <span>不足{stats.missing}</span> : null}
      {stats.duplicates > 0 ? <span>ダブり{stats.duplicates}</span> : null}
    </HStack>
  );
}
