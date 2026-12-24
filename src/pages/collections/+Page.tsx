import { useMemo, useState } from 'react';
import { FaArrowLeft, FaHeart } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { HStack, Stack, Wrap, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { LoadingRows } from '~/components/ui/loading-rows';
import { Text } from '~/components/ui/text';
import { CollectionCard } from '~/components/collection/CollectionCard';
import { CollectionCards } from '~/components/collection/CollectionCards';
import { CollectionDetail } from '~/components/collection/CollectionDetail';
import { Metadata } from '~/components/layout/Metadata';
import { PerformancePageHeading, PerformanceState } from '~/features/performances/components';
import { useAuth } from '~/hooks/useAuth';
import { useCatalog } from '~/hooks/useCatalog';
import { useMounted } from '~/hooks/useMounted';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { useOshi } from '~/hooks/useOshi';
import { useOwnership } from '~/hooks/useOwnership';
import { useUserPreference } from '~/hooks/useUserPreference';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';
import { readableText } from '~/utils/color';
import { currentMembers } from '~/utils/members';
import { toAppUrl } from '~/utils/url';
import type { Catalog, OwnershipMap } from '~/types';

export default function Page() {
  const ctx = usePageContext();
  const id = ctx.urlParsed.search['c'];
  const catalog = useCatalog();
  const {
    ownership,
    toggle,
    setCount,
    loading: ownershipLoading,
    error: ownershipError
  } = useOwnership();
  const failed = catalog.error || ownershipError;
  const mounted = useMounted();

  if (failed || catalog.loading || ownershipLoading)
    return (
      <Stack gap="4">
        <Metadata title="コレクション" helmet />
        <PerformancePageHeading title="コレクション" />
        {failed ? (
          <PerformanceState
            title="コレクションを読み込めませんでした"
            description="通信を確認して、もう一度お試しください。"
          >
            <Button variant="outline" onClick={() => window.location.reload()} minH="11">
              再読み込み
            </Button>
          </PerformanceState>
        ) : (
          <LoadingRows label="コレクションを読み込んでいます" rows={6} />
        )}
      </Stack>
    );

  if (id) {
    const collection = catalog.collections.find((c) => c.id === id);
    if (!collection) {
      return (
        <>
          <Metadata title="コレクションが見つかりません" helmet />
          <Stack gap="4" alignItems="center" py="16" textAlign="center">
            <Heading as="h1" textStyle="display" fontSize="2xl">
              コレクションが見つかりません
            </Heading>
            <Text color="fg.muted" fontSize="sm">
              削除されたか、URLが間違っています。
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
  const accountPreference = isApiConfigured && !hasE2EProfile() && Boolean(profile);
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
      <Stack gap="4">
        <PerformancePageHeading title="コレクション" description="カードをタップして所持を記録。">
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
              onClick={() => updateOshiOnly((value) => !value)}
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
                : '推しを設定すると表示されます。'}
            </Text>
            <Button variant="outline" onClick={() => setEditorOpen(true)} minH="11">
              <FaHeart />
              推しを編集
            </Button>
          </Stack>
        ) : (
          <CollectionCards>
            {visibleCollections.map((collection) => (
              <CollectionCard
                key={collection.id}
                catalog={catalog}
                collection={collection}
                ownership={ownership}
                mounted={mounted}
              />
            ))}
          </CollectionCards>
        )}
      </Stack>
    </>
  );
}
