import { Box, HStack, styled } from 'styled-system/jsx';
import type { OwnStats } from '~/utils/stats';

export function ProgressBar({ percent, label = '所持率' }: { percent: number; label?: string }) {
  const value = Math.min(100, Math.max(0, percent));
  return (
    <Box
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      borderRadius="full"
      w="full"
      h="2"
      bgColor="board.border"
      overflow="hidden"
    >
      <Box
        style={{ width: `${value}%` }}
        borderRadius="full"
        h="full"
        bgColor="accent.default"
        transition="width 0.4s ease"
        _motionReduce={{ transition: 'none' }}
      />
    </Box>
  );
}

export function StatLine({ stats, mounted = true }: { stats: OwnStats; mounted?: boolean }) {
  return (
    <HStack
      gap="3"
      alignItems="baseline"
      color="fg.muted"
      fontSize="sm"
      fontVariantNumeric="tabular-nums"
      flexWrap="wrap"
    >
      {mounted && stats.owned > 0 ? (
        <>
          <span>
            <styled.strong color="fg.default" fontSize="lg" fontWeight="900">
              {stats.owned}
            </styled.strong>
            /{stats.total}枚
          </span>
          <span>{stats.percent}%</span>
          {stats.missing > 0 ? <span>不足{stats.missing}</span> : null}
          {stats.duplicates > 0 ? <span>ダブり{stats.duplicates}</span> : null}
        </>
      ) : (
        <span>
          全{stats.total}枚{mounted ? '、未所持' : ''}
        </span>
      )}
    </HStack>
  );
}
