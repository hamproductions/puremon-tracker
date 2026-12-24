import { useMemo } from 'react';
import { Grid, HStack, Stack } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Panel } from '~/components/ui/panel';
import { Text } from '~/components/ui/text';
import { bromideCount } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';
import type { Bromide, Catalog, Collection, Member, OwnershipMap } from '~/types';

type CollectionSummary = {
  collection: Collection;
  total: number;
  missing: Bromide[];
};

type Props = {
  catalog: Catalog;
  ownership: OwnershipMap;
  oshiMembers: Member[];
  mounted: boolean;
  loading: boolean;
  error: boolean;
};

function collectionTimestamp(collection: Collection) {
  const releaseTimestamp = collection.releaseDate ? Date.parse(collection.releaseDate) : Number.NaN;
  const createdTimestamp = Date.parse(collection.createdAt);
  return Number.isFinite(releaseTimestamp)
    ? releaseTimestamp
    : Number.isFinite(createdTimestamp)
      ? createdTimestamp
      : 0;
}

function MissingCards({
  cards,
  members,
  limit
}: {
  cards: Bromide[];
  members: Map<string, Member>;
  limit: number;
}) {
  const rows = [
    ...cards
      .reduce((groups, bromide) => {
        const key = `${bromide.memberId ?? ''}:${bromide.size ?? ''}`;
        const row = groups.get(key) ?? {
          key,
          name: bromide.memberId
            ? (members.get(bromide.memberId)?.name ?? 'メンバー未設定')
            : '集合',
          size: bromide.size ?? '',
          slots: [] as string[]
        };
        row.slots.push(bromide.type || bromide.label || String(bromide.no));
        return groups.set(key, row);
      }, new Map<string, { key: string; name: string; size: string; slots: string[] }>())
      .values()
  ];
  const visible = rows.slice(0, limit);
  const hidden = rows.slice(limit).reduce((sum, row) => sum + row.slots.length, 0);

  return (
    <Stack gap="1">
      {visible.map((row) => (
        <Grid key={row.key} gap="2" alignItems="start" gridTemplateColumns="auto minmax(0, 1fr)">
          <Text color="fg.muted" fontSize="xs" whiteSpace="nowrap">
            {row.name}
            {row.size ? ` ${row.size}` : ''}
          </Text>
          <Text color="fg.default" fontSize="xs" fontVariantNumeric="tabular-nums">
            {row.slots.join(', ')}
          </Text>
        </Grid>
      ))}
      {hidden > 0 ? (
        <Text color="fg.muted" fontSize="xs">
          ほか{hidden}枚
        </Text>
      ) : null}
    </Stack>
  );
}

function CollectionRow({
  summary,
  members,
  isOshiSummary
}: {
  summary: CollectionSummary;
  members: Map<string, Member>;
  isOshiSummary: boolean;
}) {
  return (
    <Stack gap="1.5" borderColor="board.border" borderTopWidth="1px" pt="3">
      <HStack gap="3" justifyContent="space-between" alignItems="center">
        <Link
          href={toAppUrl(`/collections?c=${encodeURIComponent(summary.collection.id)}`)}
          display="inline-flex"
          flex="1"
          alignItems="center"
          minW="0"
          minH="11"
          color="fg.default"
          fontWeight="bold"
          overflowWrap="anywhere"
          _hover={{ color: 'accent.text', textDecoration: 'underline' }}
        >
          {summary.collection.title}
        </Link>
        <Text flexShrink="0" color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
          不足{summary.missing.length}枚{' / '}
          {isOshiSummary ? `推し${summary.total}枚` : `全${summary.total}枚`}
        </Text>
      </HStack>
      {summary.missing.length > 0 ? (
        <MissingCards cards={summary.missing} members={members} limit={5} />
      ) : (
        <Text color="fg.muted" fontSize="xs">
          {isOshiSummary
            ? 'このコレクションの推しカードはすべて揃っています。'
            : 'このコレクションはすべて揃っています。'}
        </Text>
      )}
    </Stack>
  );
}

export function OshiMissingCardSummary({
  catalog,
  ownership,
  oshiMembers,
  mounted,
  loading,
  error
}: Props) {
  const summary = useMemo(() => {
    const oshiIds = new Set(oshiMembers.map((member) => member.id));
    const members = new Map<string, Member>(catalog.members.map((member) => [member.id, member]));
    const cardsByCollection = new Map<string, Bromide[]>();

    for (const bromide of catalog.bromides) {
      const cards = cardsByCollection.get(bromide.collectionId) ?? [];
      cards.push(bromide);
      cardsByCollection.set(bromide.collectionId, cards);
    }

    const orderedCollections = catalog.collections
      .map((collection) => ({
        collection,
        cards: cardsByCollection.get(collection.id) ?? [],
        timestamp: collectionTimestamp(collection)
      }))
      .filter(({ cards }) => cards.length > 0)
      .sort((a, b) => b.timestamp - a.timestamp || a.collection.id.localeCompare(b.collection.id));

    const selectedCollections = orderedCollections.flatMap(({ collection, cards }) => {
      const relevantCards = oshiIds.size
        ? cards.filter((bromide) => bromide.memberId !== null && oshiIds.has(bromide.memberId))
        : cards;

      if (relevantCards.length === 0) return [];

      const missing: Bromide[] = [];
      for (const bromide of relevantCards) {
        if (bromideCount(ownership, bromide) === 0) missing.push(bromide);
      }

      return [{ collection, total: relevantCards.length, missing }];
    });

    return {
      members,
      collections: selectedCollections,
      visibleCollections: oshiIds.size
        ? selectedCollections.slice(0, 3)
        : selectedCollections.slice(0, 1),
      total: selectedCollections.reduce((count, item) => count + item.total, 0),
      missing: selectedCollections.reduce((count, item) => count + item.missing.length, 0)
    };
  }, [catalog, ownership, oshiMembers]);

  return (
    <Panel display="flex" gap="2.5" flexDirection="column">
      <HStack gap="2" justifyContent="space-between" alignItems="center" flexWrap="wrap">
        <Heading as="h2" fontSize="xl" fontWeight="bold">
          {oshiMembers.length > 0 ? '推しの不足カード' : '不足カード'}
        </Heading>
        {mounted && !loading && !error ? (
          <Link
            href={toAppUrl('/collections')}
            display="inline-flex"
            alignItems="center"
            minH="11"
            color="accent.text"
            fontSize="sm"
            fontWeight="bold"
          >
            {oshiMembers.length > 0 ? '推しを編集' : '推しを設定'}
          </Link>
        ) : null}
      </HStack>

      {!mounted || loading ? (
        <Text color="fg.muted" fontSize="sm">
          読み込み中…
        </Text>
      ) : error ? (
        <Text color="fg.muted" fontSize="sm">
          読み込めませんでした。再読み込みしてください。
        </Text>
      ) : oshiMembers.length > 0 ? (
        summary.collections.length === 0 ? (
          <Text color="fg.muted" fontSize="sm">
            推しのカードはありません。
          </Text>
        ) : (
          <Stack gap="3">
            {summary.missing === 0 ? (
              <Text color="fg.muted" fontSize="sm">
                推しのカードはすべて所持しています。
              </Text>
            ) : (
              <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
                推しの不足 {summary.missing}枚 / 対象 {summary.total}枚
              </Text>
            )}
            {summary.visibleCollections.map((item) => (
              <CollectionRow
                key={item.collection.id}
                summary={item}
                members={summary.members}
                isOshiSummary
              />
            ))}
            {summary.collections.length > summary.visibleCollections.length ? (
              <Text color="fg.muted" fontSize="xs">
                新しい{summary.visibleCollections.length}件
              </Text>
            ) : null}
          </Stack>
        )
      ) : summary.collections.length > 0 ? (
        <Stack gap="3">
          <Text color="fg.muted" fontSize="sm">
            推し未設定。最新コレクションの不足カード：
          </Text>
          <CollectionRow
            summary={summary.visibleCollections[0]}
            members={summary.members}
            isOshiSummary={false}
          />
        </Stack>
      ) : (
        <Text color="fg.muted" fontSize="sm">
          コレクションがありません。
        </Text>
      )}
    </Panel>
  );
}
