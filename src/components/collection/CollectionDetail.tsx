import { useEffect, useMemo, useState } from 'react';
import { FaArrowLeft, FaCheck, FaGear, FaPenToSquare, FaPlus } from 'react-icons/fa6';
import { Grid, HStack, Stack } from 'styled-system/jsx';
import { StatLine } from '~/components/bromide/Progress';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Panel } from '~/components/ui/panel';
import { Text } from '~/components/ui/text';
import { PhotoAddDialog } from '~/components/photo/PhotoAddDialog';
import {
  CollectionAdminDialogs,
  type CollectionEditTarget,
  type CollectionPendingDelete
} from './CollectionAdminDialogs';
import { buildMissingListText } from '~/components/trade/tradeText';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { useOshi } from '~/hooks/useOshi';
import { useOshiOnly } from '~/hooks/useOshiOnly';
import { useUserPreference } from '~/hooks/useUserPreference';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';
import type { Bromide, Catalog, Collection } from '~/types';
import { currentMembers } from '~/utils/members';
import { bromideCount, buildGrid, collectionStats, memberProgress } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';
import { formatReleaseDate, memberCountLabel } from './format';
import { CollectionToolbar } from './CollectionToolbar';
import { MemberBar } from './MemberBar';
import { NumberSheet, type CardActions } from './NumberSheet';
import { AddCardButton, PhotoSheet, PhotoTable, type PhotoActions } from './CollectionGridViews';
import { SelectedCardBar } from './SelectedCardBar';
import { EmptyCards, SectionBlock } from './SectionBlock';
import { buildSections, splitByOwnership } from './sections';
import { useCollectionEditing } from './useCollectionEditing';

interface CollectionDetailProps {
  catalog: Catalog;
  collection: Collection;
  ownership: Record<string, number>;
  setCount: (id: string, count: number, legacyIds?: string[]) => void;
}

interface CollectionViewPreference {
  missingOnly: boolean;
  byMember: boolean;
  compact?: boolean;
  size?: string;
  gridCellMin: number;
}

export function CollectionDetail({
  catalog,
  collection,
  ownership,
  setCount
}: CollectionDetailProps) {
  const { isAdmin, profile } = useAuth();
  const { toast } = useToaster();
  const selectableMembers = currentMembers(catalog.members);
  const defaultView = useMemo<CollectionViewPreference>(
    () => ({
      missingOnly: false,
      byMember: false,
      size: undefined,
      gridCellMin: collection.kind === 'mixed' ? 148 : 116
    }),
    [collection.kind]
  );
  const [view, setView] = useUserPreference(`collection-view:${collection.id}`, defaultView);
  const [deviceCompactByCollection, setDeviceCompactByCollection] = useLocalStorage<
    Record<string, boolean>
  >('puremon:collection-compact', {});
  const accountPreference = isApiConfigured && !hasE2EProfile() && Boolean(profile);
  const [isNarrow, setIsNarrow] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoTargetId, setPhotoTargetId] = useState<string | null>(null);
  const missingOnly = view.missingOnly;
  const byMember = view.byMember;
  const savedCompact = accountPreference
    ? view.compact
    : (deviceCompactByCollection?.[collection.id] ?? view.compact);
  const gridCellMin = view.gridCellMin;
  const sections = useMemo(() => buildSections(catalog, collection), [catalog, collection]);
  const cards = useMemo(
    () => sections.flatMap((section) => section.sizes.flatMap((group) => group.cards)),
    [sections]
  );
  const photoCount = cards.filter((card) => card.imageUrl).length;
  const [grouping, setGrouping] = useState(ownership);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { oshi } = useOshi();
  const [oshiOnly, setOshiOnly] = useOshiOnly();
  const setMissingOnly = (missingOnly: boolean) => {
    setGrouping(ownership);
    setView((prev) => ({ ...prev, missingOnly }));
  };
  const setByMember = (byMember: boolean) => {
    setGrouping(ownership);
    setView((prev) => ({ ...prev, byMember }));
  };
  const setCompact = (compact: boolean) => {
    setGrouping(ownership);
    if (accountPreference) setView((prev) => ({ ...prev, compact }));
    else {
      setDeviceCompactByCollection((prev) => ({ ...prev, [collection.id]: compact }));
    }
  };
  const setGridCellMin = (gridCellMin: number) => setView((prev) => ({ ...prev, gridCellMin }));
  const directImageEdit = isAdmin;
  const canSubmitImage = isAdmin || Boolean(profile);
  const [pendingDelete, setPendingDelete] = useState<CollectionPendingDelete | null>(null);

  const { pickImage, retagItem, addItem, removeItem, removeImage } =
    useCollectionEditing(collection);
  const adminEdit = isAdmin && editMode;
  const isMixed = collection.kind === 'mixed';
  const [editTarget, setEditTarget] = useState<CollectionEditTarget | null>(null);
  const [addNo, setAddNo] = useState(1);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 640px)');
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const stats = collectionStats(catalog, collection.id, ownership);
  const date = formatReleaseDate(collection.releaseDate);
  const isComplete = stats.total > 0 && stats.missing === 0;

  const changeCount = (bromide: Bromide, count: number) =>
    setCount(bromide.id, count, bromide.legacyIds);
  const tapCard = (bromide: Bromide) => {
    const count = bromideCount(ownership, bromide);
    if (count === 0) changeCount(bromide, 1);
    else if (count === 1 && selectedId === bromide.id) changeCount(bromide, 0);
    setSelectedId(bromide.id);
  };
  const copyMissingList = async () => {
    const missing = cards.filter((bromide) => bromideCount(ownership, bromide) === 0);
    try {
      await navigator.clipboard.writeText(buildMissingListText(catalog, collection.id, missing));
      toast({ title: '不足リストをコピーしました', type: 'success' });
    } catch {
      toast({
        title: 'コピーできませんでした',
        type: 'error'
      });
    }
  };
  const photos =
    adminEdit || !(savedCompact ?? (photoCount * 2 < cards.length || cards.length === 0));
  const oshiSections = sections.filter(
    (section) => section.member && oshi.includes(section.member.id)
  );
  const canFilterOshi = oshiSections.length > 0 && oshiSections.length < sections.length;
  const visibleSections = (
    canFilterOshi && oshiOnly && !adminEdit ? oshiSections : sections
  ).filter(
    (section) =>
      !missingOnly ||
      adminEdit ||
      section.sizes.some(
        (group) => splitByOwnership(group.cards, grouping, ownership, true).missing.length > 0
      )
  );
  const selected = sections
    .flatMap((section) =>
      section.sizes.flatMap((group) => group.cards.map((bromide) => ({ section, bromide })))
    )
    .find(({ bromide }) => bromide.id === selectedId);
  const cardActions: CardActions = {
    ownership,
    grouping,
    missingOnly,
    selectedId,
    onTap: tapCard,
    onCount: changeCount
  };
  const photoActions: PhotoActions = {
    ...cardActions,
    gridCellMin,
    adminEdit,
    imageEdit: adminEdit,
    canPickImage: canSubmitImage,
    pickImage,
    removeImage: (bromide) => setPendingDelete({ kind: 'image', bromide }),
    ...(adminEdit && isMixed
      ? {
          onEditItem: (bromide: Bromide) => setEditTarget({ mode: 'retag', bromide }),
          onRemoveItem: (bromide: Bromide) => setPendingDelete({ kind: 'card', bromide })
        }
      : {})
  };
  const canUseTable =
    collection.kind === 'member_grid' &&
    sections.length > 1 &&
    !isNarrow &&
    !(canFilterOshi && oshiOnly);
  const tableGrids =
    photos && canUseTable && !byMember
      ? (collection.sizes?.length ? collection.sizes : [undefined]).map((size) =>
          buildGrid(catalog, collection, size)
        )
      : [];

  const openPhotoDialog = () => {
    if (!profile) {
      toast({
        title: adminEdit ? '画像登録にはログインが必要です' : '画像投稿にはログインが必要です',
        type: 'error'
      });
      return;
    }
    setPhotoTargetId(null);
    setPhotoOpen(true);
  };

  return (
    <Stack gap="4">
      <Stack gap="1">
        <HStack gap="3" justifyContent="space-between">
          <Link
            href={toAppUrl('/collections')}
            display="inline-flex"
            gap="1.5"
            alignItems="center"
            minH="11"
            color="fg.muted"
            fontSize="sm"
            _hover={{ color: 'accent.text', textDecoration: 'none' }}
          >
            <FaArrowLeft size={12} />
            コレクション一覧
          </Link>
          <Button
            variant="ghost"
            onClick={openPhotoDialog}
            minH="11"
            mr="-2"
            px="2"
            color="accent.text"
          >
            <FaPlus />
            画像を追加
          </Button>
        </HStack>
        <HStack alignItems="baseline" rowGap="0" columnGap="3" flexWrap="wrap">
          <Heading
            as="h1"
            textStyle="display"
            minW="0"
            fontSize={{ base: '2xl', md: '3xl' }}
            lineHeight="1.35"
            overflowWrap="anywhere"
          >
            {collection.title}
          </Heading>
          <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
            {[date, memberCountLabel(collection)].filter(Boolean).join('　')}
          </Text>
          {isComplete ? (
            <Badge size="sm" variant="solid" colorPalette="green" alignSelf="center">
              コンプ
            </Badge>
          ) : null}
        </HStack>
        {collection.description ? (
          <Text color="fg.muted" fontSize="sm">
            {collection.description}
          </Text>
        ) : null}
      </Stack>

      <Panel display="flex" gap="4" flexDirection="column">
        <Stack gap="1.5">
          <StatLine stats={stats} />
          <MemberBar
            parts={memberProgress(catalog, collection.id, ownership)}
            label={`${collection.title}の所持枚数`}
          />
          {(collection.sizes?.length ?? 0) > 1 ? (
            <HStack
              rowGap="0"
              columnGap="3"
              color="fg.muted"
              fontSize="xs"
              fontVariantNumeric="tabular-nums"
              flexWrap="wrap"
            >
              {collection.sizes?.map((size) => {
                const part = collectionStats(catalog, collection.id, ownership, size);
                return (
                  <span key={size}>
                    {size} {part.owned}/{part.total}枚
                  </span>
                );
              })}
            </HStack>
          ) : null}
        </Stack>
        <HStack
          justifyContent="space-between"
          alignItems="start"
          rowGap="4"
          columnGap="6"
          flexWrap="wrap"
        >
          {cards.length > 0 ? (
            <>
              <HStack
                gap="2"
                w={{ base: 'full', md: 'auto' }}
                flexWrap={{ base: 'nowrap', md: 'wrap' }}
              >
                <Button
                  variant="outline"
                  onClick={() => void copyMissingList()}
                  flex={{ base: '1', md: 'none' }}
                  minH="11"
                  px="3"
                  fontWeight="semibold"
                >
                  不足リストをコピー
                </Button>
                <Button asChild variant="outline" flex={{ base: '1', md: 'none' }} minH="11" px="3">
                  <Link
                    href={toAppUrl(`/trade?c=${encodeURIComponent(collection.id)}`)}
                    color="fg.default"
                    fontWeight="semibold"
                    _hover={{ textDecoration: 'none' }}
                  >
                    譲渡テキストを作る
                  </Link>
                </Button>
              </HStack>
              <CollectionToolbar
                photos={photos}
                onPhotosChange={(next) => setCompact(!next)}
                missingOnly={missingOnly}
                onMissingOnlyChange={setMissingOnly}
                oshiOnly={oshiOnly}
                onOshiOnlyChange={canFilterOshi ? setOshiOnly : undefined}
                byMember={byMember}
                onByMemberChange={canUseTable ? setByMember : undefined}
                gridCellMin={gridCellMin}
                onGridCellMinChange={setGridCellMin}
              />
            </>
          ) : null}
          {isAdmin ? (
            <HStack gap="2" flexWrap="wrap">
              <Button asChild variant="outline" minH="11" px="3">
                <Link
                  href={toAppUrl(`/admin?collection=${collection.id}`)}
                  color="fg.default"
                  fontWeight="semibold"
                  _hover={{ textDecoration: 'none' }}
                >
                  <FaGear />
                  コレクション編集
                </Link>
              </Button>
              <Button
                variant={editMode ? 'solid' : 'outline'}
                onClick={() => setEditMode((v) => !v)}
                minH="11"
                px="3"
                fontWeight="semibold"
              >
                {editMode ? <FaCheck /> : <FaPenToSquare />}
                {editMode ? '画像管理を終了' : '画像を管理'}
              </Button>
            </HStack>
          ) : null}
        </HStack>
        {adminEdit ? (
          <Text color="accent.text" fontSize="xs">
            画像ボタンで登録・差し替え、ゴミ箱で画像削除できます。
            {isMixed
              ? ' カード本体タップでメンバー変更、× でカード削除、末尾の「＋」で追加できます。'
              : ''}
          </Text>
        ) : null}
      </Panel>

      {visibleSections.length === 0 ? (
        <EmptyCards total={stats.total} missing={stats.missing} />
      ) : tableGrids.length > 0 ? (
        tableGrids.map((grid) =>
          grid.kind === 'member_grid' ? (
            <PhotoTable key={grid.size ?? 'one'} grid={grid} {...photoActions} />
          ) : null
        )
      ) : (
        <Grid
          gap={{ base: '0', md: '3' }}
          alignItems="start"
          mx={{ base: '-4', md: '0' }}
          columns={{ base: 1, lg: photos || visibleSections.length === 1 ? 1 : 2 }}
        >
          {visibleSections.map((section) => (
            <SectionBlock key={section.key} section={section} ownership={ownership}>
              {photos ? (
                <PhotoSheet section={section} {...photoActions} />
              ) : (
                <NumberSheet section={section} {...cardActions} />
              )}
            </SectionBlock>
          ))}
        </Grid>
      )}

      {adminEdit && isMixed ? (
        <AddCardButton
          onClick={() => {
            setAddNo(1);
            setEditTarget({ mode: 'add' });
          }}
        />
      ) : null}

      {adminEdit || cards.length === 0 ? null : (
        <SelectedCardBar
          selected={selected}
          count={selected ? bromideCount(ownership, selected.bromide) : 0}
          onCount={(count) => selected && changeCount(selected.bromide, count)}
        />
      )}

      <CollectionAdminDialogs
        selectableMembers={selectableMembers}
        editTarget={editTarget}
        addNo={addNo}
        onAddNoChange={setAddNo}
        onEditTargetChange={setEditTarget}
        onAddItem={addItem}
        onRetagItem={retagItem}
        pendingDelete={pendingDelete}
        onPendingDeleteChange={setPendingDelete}
        onPickImage={pickImage}
        onRemoveImage={removeImage}
        onRemoveCard={removeItem}
      />

      <PhotoAddDialog
        catalog={catalog}
        collection={collection}
        open={photoOpen}
        onOpenChange={setPhotoOpen}
        initialTargetId={photoTargetId}
        adminEdit={directImageEdit}
      />
    </Stack>
  );
}
