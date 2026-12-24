import { useMemo, useState } from 'react';
import { FaHeart } from 'react-icons/fa6';
import { HStack, Stack, Wrap, styled } from 'styled-system/jsx';
import { Metadata } from '~/components/layout/Metadata';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { PerformancePageHeading } from '~/features/performances/components';
import { useOshi } from '~/hooks/useOshi';
import { useOshiOnly } from '~/hooks/useOshiOnly';
import type { Catalog, OwnershipMap } from '~/types';
import { readableText } from '~/utils/color';
import { currentMembers } from '~/utils/members';
import { toAppUrl } from '~/utils/url';
import { CollectionCard } from './CollectionCard';
import { CollectionCards } from './CollectionCards';

export function CollectionList({
  catalog,
  ownership,
  mounted
}: {
  catalog: Catalog;
  ownership: OwnershipMap;
  mounted: boolean;
}) {
  const { oshi, toggleOshi, loading: oshiLoading } = useOshi();
  const [oshiOnly, setOshiOnly] = useOshiOnly();
  const [editorOpen, setEditorOpen] = useState(false);
  const members = useMemo(() => currentMembers(catalog.members), [catalog.members]);
  const oshiMemberIds = useMemo(
    () => new Set(members.filter((member) => oshi.includes(member.id)).map((member) => member.id)),
    [members, oshi]
  );
  const years = useMemo(() => {
    const oshiCollections = new Set(
      catalog.bromides
        .filter((bromide) => bromide.memberId && oshiMemberIds.has(bromide.memberId))
        .map((bromide) => bromide.collectionId)
    );
    const groups = new Map<string, Catalog['collections']>();
    for (const collection of catalog.collections) {
      if (oshiOnly && !oshiCollections.has(collection.id)) continue;
      const year = collection.releaseDate?.slice(0, 4) ?? '';
      groups.set(year, [...(groups.get(year) ?? []), collection]);
    }
    return [...groups];
  }, [catalog.bromides, catalog.collections, oshiMemberIds, oshiOnly]);

  return (
    <>
      <Metadata title="コレクション" helmet />
      <Stack gap="4">
        <PerformancePageHeading title="コレクション">
          <Link
            href={toAppUrl('/trade')}
            display="inline-flex"
            flexShrink="0"
            alignItems="center"
            minH="11"
            color="accent.text"
            fontSize="sm"
            fontWeight="bold"
          >
            譲渡テキスト
          </Link>
        </PerformancePageHeading>

        <Stack
          zIndex="20"
          position={{ base: 'sticky', md: 'static' }}
          top="14"
          gap="2"
          mx={{ base: '-4', md: '0' }}
          py="2"
          px={{ base: '4', md: '0' }}
          bgColor="board.canvas"
        >
          <HStack gap="2">
            <Button
              variant={oshiOnly ? 'solid' : 'outline'}
              aria-pressed={oshiOnly}
              onClick={() => setOshiOnly(!oshiOnly)}
              flex={{ base: '1', md: 'none' }}
              minH="11"
            >
              <FaHeart />
              推しのカードだけ
            </Button>
            <Button
              variant="outline"
              aria-expanded={editorOpen}
              onClick={() => setEditorOpen((value) => !value)}
              minH="11"
            >
              推しを編集{oshiMemberIds.size ? ` (${oshiMemberIds.size})` : ''}
            </Button>
          </HStack>
          {editorOpen ? (
            <Stack gap="2" borderColor="board.border" borderTopWidth="1px" pt="2">
              <Text fontSize="sm" fontWeight="bold">
                推しメン
              </Text>
              <Wrap gap="2">
                {members.map((member) => {
                  const selected = oshiMemberIds.has(member.id);
                  return (
                    <styled.button
                      key={member.id}
                      type="button"
                      disabled={oshiLoading}
                      onClick={() => toggleOshi(member.id)}
                      aria-pressed={selected}
                      aria-label={`${member.name}を${selected ? '推しから解除' : '推しに設定'}`}
                      style={{
                        backgroundColor: selected ? member.color : 'transparent',
                        borderColor: member.color,
                        ...(selected ? { color: readableText(member.color) } : {})
                      }}
                      cursor="pointer"
                      display="inline-flex"
                      gap="1.5"
                      alignItems="center"
                      borderRadius="full"
                      borderWidth="1.5px"
                      minH="11"
                      py="1"
                      px="3"
                      color="fg.default"
                      fontSize="xs"
                      fontWeight="bold"
                    >
                      {selected ? <FaHeart size={9} /> : null}
                      {member.name}
                    </styled.button>
                  );
                })}
              </Wrap>
            </Stack>
          ) : null}
        </Stack>

        {oshiOnly && years.length === 0 ? (
          <Stack gap="2" alignItems="center" py="10" textAlign="center">
            <Text color="fg.muted" fontSize="sm">
              {oshiMemberIds.size
                ? '推しのカードがあるコレクションはありません。'
                : '推しを設定すると表示されます。'}
            </Text>
            <Button variant="outline" onClick={() => setEditorOpen(true)} minH="11">
              <FaHeart />
              推しを編集
            </Button>
          </Stack>
        ) : (
          years.map(([year, collections]) => (
            <Stack as="section" key={year} gap="2">
              <Heading as="h2" fontSize="lg" fontWeight="bold">
                {year ? `${year}年` : '発売日未登録'}
              </Heading>
              <CollectionCards>
                {collections.map((collection) => (
                  <CollectionCard
                    key={collection.id}
                    catalog={catalog}
                    collection={collection}
                    ownership={ownership}
                    mounted={mounted}
                    onlyMembers={oshiOnly ? oshiMemberIds : undefined}
                  />
                ))}
              </CollectionCards>
            </Stack>
          ))
        )}
      </Stack>
    </>
  );
}
