import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import type { Bromide, OwnershipMap } from '~/types';
import { ownedCount } from './sections';

function Count({ label, value, fill }: { label: string; value: number; fill?: string }) {
  return (
    <HStack gap="1" color="fg.muted" fontSize="xs" lineHeight="1.4" whiteSpace="nowrap">
      <Box
        style={fill ? { backgroundColor: fill, borderColor: fill } : undefined}
        flexShrink="0"
        borderColor="board.control"
        borderRadius="xs"
        borderWidth="1px"
        w="2"
        h="2"
      />
      {label}
      {value}
    </HStack>
  );
}

export function OwnershipCounts({
  size,
  color,
  cards,
  ownership,
  inline = false
}: {
  size: string | null;
  color: string;
  cards: Bromide[];
  ownership: OwnershipMap;
  inline?: boolean;
}) {
  const owned = ownedCount(cards, ownership);
  const missing = cards.length - owned;
  return (
    <Stack
      gap={inline ? '3' : '0.5'}
      direction={inline ? 'row' : 'column'}
      alignItems={inline ? 'center' : undefined}
      fontVariantNumeric="tabular-nums"
    >
      {size ? (
        <styled.span fontSize="sm" fontWeight="bold" lineHeight="1.4" overflowWrap="anywhere">
          {size}
        </styled.span>
      ) : null}
      {missing > 0 ? <Count label="不足" value={missing} /> : null}
      {owned > 0 ? <Count label="所持" value={owned} fill={color} /> : null}
    </Stack>
  );
}
