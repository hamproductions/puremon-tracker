import { useMemo, useState } from 'react';
import { FaArrowLeft, FaHeart } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Grid, HStack, Stack, Wrap, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { CollectionCard } from '~/components/collection/CollectionCard';
import { CollectionDetail } from '~/components/collection/CollectionDetail';
import { Metadata } from '~/components/layout/Metadata';
import { useAuth } from '~/hooks/useAuth';
import { useCatalog } from '~/hooks/useCatalog';
import { useMounted } from '~/hooks/useMounted';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { useOshi } from '~/hooks/useOshi';
import { useOwnership } from '~/hooks/useOwnership';
import { useUserPreference } from '~/hooks/useUserPreference';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isSupabaseConfigured } from '~/lib/supabase';
import { readableText } from '~/utils/color';
import { currentMembers } from '~/utils/members';
import { toAppUrl } from '~/utils/url';
import type { Catalog, OwnershipMap } from '~/types';

export default function Page() {
  const ctx = usePageContext();
  const id = ctx.urlParsed.search['c'];
  const catalog = useCatalog();
  const { ownership, toggle, setCount } = useOwnership();
  const mounted = useMounted();

  if (id) {
    const collection = catalog.collections.find((c) => c.id === id);
    if (!collection) {
      return (
        <>
          <Metadata title="コレクションが見つかりません" helmet />
          <Stack gap="4" alignItems="center" py="16" textAlign="center">
            <Heading textStyle="display" fontSize="2xl">
              コレクションが見つかりません
            </Heading>
            <Text color="fg.muted" fontSize="sm">
              指定されたコレクションは存在しないか、削除された可能性があります。
            </Text>
            <Link href={toAppUrl('/collections')} _hover={{ textDecoration: 'none' }}>
              <Button variant="outline">
                <FaArrowLeft />
                コレクション一覧へ
              </Button>
            </Link>
          </Stack>
        </>
      );
    }
    return (
      <>
        <Metadata title={collection.title} helmet />
        <CollectionDetail
          catalog={catalog}
          collection={collection}
          ownership={ownership}
          mounted={mounted}
          toggle={toggle}
          setCount={setCount}
        />
      </>
    );
  }

  return <CollectionList catalog={catalog} ownership={ownership} mounted={mounted} />;
}

function CollectionList({
  catalog,
  ownership,
  mounted
}: {
  catalog: Catalog;
  ownership: OwnershipMap;
  mounted: boolean;
}) {
  const { oshi, toggleOshi } = useOshi();
  const { profile } = useAuth();
  const [accountOshiOnly, setAccountOshiOnly] = useUserPreference('collections-oshi-only', false);
  const [deviceOshiOnly, setDeviceOshiOnly] = useLocalStorage<boolean>(
    'puremon:collections-oshi-only',
    false
  );
  const accountPreference = isSupabaseConfigured && !hasE2EProfile() && Boolean(profile);
  const oshiOnly = accountPreference ? accountOshiOnly : (deviceOshiOnly ?? false);
  const [editorOpen, setEditorOpen] = useState(false);
  const members = useMemo(() => currentMembers(catalog.members), [catalog.members]);
  const oshiMemberIds = useMemo(
    () => new Set(members.filter((member) => oshi.includes(member.id)).map((member) => member.id)),
    [members, oshi]
  );
  const collectionMemberIds = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const bromide of catalog.bromides) {
      if (!bromide.memberId) continue;
      const memberIds = map.get(bromide.collectionId) ?? new Set<string>();
      memberIds.add(bromide.memberId);
      map.set(bromide.collectionId, memberIds);
    }
    return map;
  }, [catalog.bromides]);
  const visibleCollections = useMemo(() => {
    if (!oshiOnly) return catalog.collections;
    return catalog.collections.filter((collection) => {
      const memberIds = collectionMemberIds.get(collection.id);
      for (const memberId of oshiMemberIds) {
        if (memberIds?.has(memberId)) return true;
      }
      return false;
    });
  }, [catalog.collections, collectionMemberIds, oshiMemberIds, oshiOnly]);
  const updateOshiOnly = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(oshiOnly) : next;
    if (accountPreference) setAccountOshiOnly(value);
    else setDeviceOshiOnly(value);
  };

  return (
    <>
      <Metadata title="コレクション" helmet />
      <Stack gap="5">
        <Stack gap="1.5">
          <Heading textStyle="display" fontSize={{ base: '2xl', md: '3xl' }} lineHeight="1.1">
            コレクション
          </Heading>
          <Text color="fg.muted" fontSize={{ base: 'sm', md: 'md' }}>
            タップしてブロマイドの所持・未所持を記録しよう。新しいコレクションが上に並びます。
          </Text>
        </Stack>

        <Stack
          zIndex="20"
          position={{ base: 'sticky', md: 'static' }}
          top="14"
          gap="2"
          borderColor={{ base: 'board.border', md: 'transparent' }}
          borderRadius="xl"
          borderWidth={{ base: '1px', md: '0' }}
          p={{ base: '2', md: '0' }}
          bgColor={{ base: 'board.panelSolid', md: 'transparent' }}
        >
          <HStack gap="2">
            <Button
              variant={oshiOnly ? 'solid' : 'outline'}
              aria-pressed={oshiOnly}
              onClick={() => updateOshiOnly((value) => !value)}
              flex="1"
              minH="11"
            >
              <FaHeart />
              推しのカードがあるコレクション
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

        {oshiOnly && visibleCollections.length === 0 ? (
          <Stack gap="2" alignItems="center" py="10" textAlign="center">
            <Text color="fg.muted" fontSize="sm">
              {oshiMemberIds.size
                ? '推しのカードがあるコレクションはありません。'
                : '推しメンを選ぶと、該当するコレクションが表示されます。'}
            </Text>
            <Button variant="outline" onClick={() => setEditorOpen(true)} minH="11">
              <FaHeart />
              推しを編集
            </Button>
          </Stack>
        ) : (
          <Grid gap="3.5" columns={{ base: 1, sm: 2, lg: 3 }}>
            {visibleCollections.map((collection) => (
              <CollectionCard
                key={collection.id}
                catalog={catalog}
                collection={collection}
                ownership={ownership}
                mounted={mounted}
              />
            ))}
          </Grid>
        )}
      </Stack>
    </>
  );
}
