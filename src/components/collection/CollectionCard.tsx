import { Box, HStack, Stack } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { ProgressBar, StatLine } from '~/components/bromide/Progress';
import type { Catalog, Collection } from '~/types';
import { collectionStats } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';
import { collectionColors, formatReleaseDate, memberCountLabel } from './format';

interface CollectionCardProps {
  catalog: Catalog;
  collection: Collection;
  ownership: Record<string, number>;
  mounted: boolean;
}

export function CollectionCard({ catalog, collection, ownership, mounted }: CollectionCardProps) {
  const stats = collectionStats(catalog, collection.id, ownership);
  const colors = collectionColors(catalog, collection).slice(0, 7);
  const details = [formatReleaseDate(collection.releaseDate), memberCountLabel(collection)]
    .filter(Boolean)
    .join('　');

  return (
    <Link
      href={toAppUrl(`/collections?c=${collection.id}`)}
      display="block"
      borderColor="board.border"
      borderTopWidth={{ base: '1px', md: '0' }}
      borderRadius={{ base: '0', md: 'xl' }}
      py="4"
      px={{ base: '4', md: '5' }}
      color="fg.default"
      bgColor="board.panelSolid"
      _first={{ borderTopWidth: '0' }}
      _hover={{ bgColor: 'accent.subtle', textDecoration: 'none' }}
    >
      <Stack gap="2.5">
        <Stack gap="0.5">
          <HStack gap="3" justifyContent="space-between" alignItems="center">
            <Text minW="0" fontSize="md" fontWeight="bold" lineHeight="1.4" overflowWrap="anywhere">
              {collection.title}
            </Text>
            {mounted && stats.percent === 100 ? (
              <Badge size="sm" variant="solid" colorPalette="green" flexShrink="0">
                コンプ
              </Badge>
            ) : (
              <HStack aria-hidden="true" gap="0.5" flexShrink="0">
                {colors.map((color, index) => (
                  <Box
                    key={index}
                    style={{ backgroundColor: color }}
                    borderRadius="full"
                    w="2"
                    h="2"
                  />
                ))}
              </HStack>
            )}
          </HStack>
          {details ? (
            <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
              {details}
            </Text>
          ) : null}
          {collection.description ? (
            <Text color="fg.muted" fontSize="xs" truncate>
              {collection.description}
            </Text>
          ) : null}
        </Stack>
        {mounted && stats.owned > 0 ? (
          <ProgressBar percent={stats.percent} label={`${collection.title}の所持率`} />
        ) : null}
        <StatLine stats={stats} mounted={mounted} />
      </Stack>
    </Link>
  );
}
