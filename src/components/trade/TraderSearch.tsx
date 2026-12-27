import { useState } from 'react';
import { FaXTwitter } from 'react-icons/fa6';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { FilterChip } from '~/components/ui/filter-chip';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import { PerformancePanel } from '~/features/performances/components';
import type { Collection, Member } from '~/types';
import { tradeSearchUrl } from './tradeSearch';
import { ALL_MEMBERS, OSHI_MEMBERS } from './wants';

export function TraderSearch({
  members,
  oshi,
  collection
}: {
  members: Member[];
  oshi: string[];
  collection?: Collection;
}) {
  const favourites = members.filter((member) => oshi.includes(member.id));
  const [picked, setPicked] = useState<string | null>(null);
  const [onlyCollection, setOnlyCollection] = useState(false);
  const value = picked ?? (favourites.length ? OSHI_MEMBERS : ALL_MEMBERS);
  const options = [
    { key: ALL_MEMBERS, label: 'すべて' },
    ...(favourites.length ? [{ key: OSHI_MEMBERS, label: '推し' }] : []),
    ...members.map(({ id, name }) => ({ key: id, label: name }))
  ];
  const href = tradeSearchUrl({
    members: value === OSHI_MEMBERS ? favourites : members.filter((member) => member.id === value),
    title: onlyCollection ? collection?.title : undefined
  });

  return (
    <PerformancePanel>
      <Stack gap="3">
        <Stack gap="0.5">
          <Heading as="h2" fontSize="lg">
            交換相手を探す
          </Heading>
          <Text color="fg.muted" fontSize="sm">
            2週間以内の投稿をXで探します。
          </Text>
        </Stack>
        <Box mx={{ base: '-4', md: '0' }} px={{ base: '4', md: '0' }} overflowX="auto">
          <HStack role="group" aria-label="探すメンバー" gap="1.5" minW="max-content">
            {options.map(({ key, label }) => (
              <FilterChip key={key} active={value === key} onClick={() => setPicked(key)}>
                {label}
              </FilterChip>
            ))}
          </HStack>
        </Box>
        <HStack gap="2" flexWrap="wrap">
          <Button asChild flex={{ base: '1', md: 'none' }} minH="11">
            <a href={href} target="_blank" rel="noopener noreferrer">
              <FaXTwitter />
              Xで探す
            </a>
          </Button>
          {collection ? (
            <FilterChip active={onlyCollection} onClick={() => setOnlyCollection(!onlyCollection)}>
              {collection.title}だけ
            </FilterChip>
          ) : null}
        </HStack>
      </Stack>
    </PerformancePanel>
  );
}
