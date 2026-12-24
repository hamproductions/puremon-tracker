import type { ReactNode } from 'react';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { Panel } from '~/components/ui/panel';
import { Text } from '~/components/ui/text';
import type { OwnershipMap } from '~/types';
import { GROUP_COLOR } from './MemberBar';
import { ownedCount, type CardSection } from './sections';

export function SectionBlock({
  section,
  ownership,
  children
}: {
  section: CardSection;
  ownership: OwnershipMap;
  children: ReactNode;
}) {
  const cards = section.sizes.flatMap((group) => group.cards);
  return (
    <Stack
      as="section"
      aria-label={section.title}
      gap="3"
      borderColor="board.border"
      borderTopWidth={{ base: '1px', md: '0' }}
      borderRadius={{ base: '0', md: 'xl' }}
      py="4"
      px={{ base: '4', md: '5' }}
      bgColor="board.panelSolid"
      _first={{ borderTopWidth: '0' }}
    >
      <HStack gap="2">
        <Box
          style={{ backgroundColor: section.member?.color ?? GROUP_COLOR }}
          flexShrink="0"
          borderRadius="full"
          w="3"
          h="3"
        />
        <Heading as="h2" minW="0" fontSize="md" fontWeight="bold" truncate>
          {section.title}
        </Heading>
        <Text ml="auto" color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {ownedCount(cards, ownership)}/{cards.length}
        </Text>
      </HStack>
      {children}
    </Stack>
  );
}

export function EmptyCards({ total, missing }: { total: number; missing: number }) {
  return (
    <Panel py="10" textAlign="center">
      <Text fontWeight="bold">
        {total === 0
          ? 'カードがありません'
          : missing === 0
            ? 'コンプしています'
            : '推しのカードはすべて揃っています'}
      </Text>
      {total > 0 ? (
        <Text color="fg.muted" fontSize="sm">
          {missing === 0
            ? '不足しているカードはありません。'
            : `ほかのカードが${missing}枚不足しています。`}
        </Text>
      ) : null}
    </Panel>
  );
}
