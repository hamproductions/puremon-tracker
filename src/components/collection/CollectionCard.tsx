import { HStack, Stack, styled } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import type { Catalog, Collection } from '~/types';
import { memberProgress } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';
import { formatReleaseDate } from './format';
import { MemberBar } from './MemberBar';

interface CollectionCardProps {
  catalog: Catalog;
  collection: Collection;
  ownership: Record<string, number>;
  mounted: boolean;
  onlyMembers?: ReadonlySet<string>;
}

export function CollectionCard({
  catalog,
  collection,
  ownership,
  mounted,
  onlyMembers
}: CollectionCardProps) {
  const allParts = memberProgress(catalog, collection.id, mounted ? ownership : {});
  const parts = allParts.filter(
    (part) => !onlyMembers || (part.member && onlyMembers.has(part.member.id))
  );
  const total = parts.reduce((sum, part) => sum + part.total, 0);
  const owned = parts.reduce((sum, part) => sum + part.owned, 0);
  const members = parts.flatMap((part) => (part.member ? [part.member.name] : []));
  const duplicates = parts.reduce((sum, part) => sum + part.duplicates, 0);
  const complete = total > 0 && allParts.every((part) => part.owned === part.total);
  const progress = [
    complete ? null : `${Math.round((owned / total) * 100)}%`,
    total > owned ? `不足${total - owned}` : null,
    duplicates > 0 ? `ダブり${duplicates}` : null
  ];
  const details = [
    formatReleaseDate(collection.releaseDate),
    members.length > 2 ? `${members.length}人` : members.join('、') || '集合写真',
    collection.description
  ];

  return (
    <Link
      href={toAppUrl(`/collections?c=${collection.id}`)}
      display="block"
      borderColor="board.border"
      borderTopWidth={{ base: '1px', md: '0' }}
      borderRadius={{ base: '0', md: 'xl' }}
      py="3.5"
      px={{ base: '4', md: '5' }}
      color="fg.default"
      bgColor="board.panelSolid"
      _first={{ borderTopWidth: '0' }}
      _hover={{ bgColor: 'accent.subtle', textDecoration: 'none' }}
    >
      <Stack gap="2">
        <HStack gap="3" justifyContent="space-between" alignItems="baseline">
          <Text minW="0" fontSize="md" fontWeight="bold" lineHeight="1.4" overflowWrap="anywhere">
            {collection.title}
          </Text>
          <Text
            flexShrink="0"
            color="fg.muted"
            fontSize="sm"
            fontVariantNumeric="tabular-nums"
            lineHeight="1.4"
          >
            {owned > 0 ? (
              <styled.strong color="fg.default" fontSize="lg" fontWeight="900">
                {owned}
              </styled.strong>
            ) : null}
            {owned > 0 ? `/${total}枚` : `${total}枚`}
          </Text>
        </HStack>
        <MemberBar parts={parts} label={`${collection.title}の所持枚数`} />
        <HStack
          gap="3"
          justifyContent="space-between"
          color="fg.muted"
          fontVariantNumeric="tabular-nums"
        >
          <Text minW="0" fontSize="xs" truncate>
            {details.filter(Boolean).join('　')}
          </Text>
          <HStack gap="2" flexShrink="0">
            {owned > 0 ? <Text fontSize="xs">{progress.filter(Boolean).join('　')}</Text> : null}
            {complete ? (
              <Badge size="sm" variant="solid" colorPalette="green">
                コンプ
              </Badge>
            ) : null}
          </HStack>
        </HStack>
      </Stack>
    </Link>
  );
}
