import { useEffect, useMemo, useState } from 'react';
import { FaArrowLeft, FaCheck, FaGear, FaPenToSquare, FaPlus } from 'react-icons/fa6';
import { HStack, Stack } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { PhotoAddDialog } from '~/components/photo/PhotoAddDialog';
import {
  CollectionAdminDialogs,
  type CollectionEditTarget,
  type CollectionPendingDelete
} from './CollectionAdminDialogs';
import { buildMissingListText } from '~/components/trade/tradeText';
import { buildSlotsFromItems } from '~/components/admin/CollectionEditor';
import { assignBromideImage } from '~/lib/assignImage';
import { deleteBromideImage } from '~/lib/storage';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { catalogActions } from '~/hooks/useCatalog';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { useUserPreference } from '~/hooks/useUserPreference';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';
import type { Bromide, BromideSpec, Catalog, Collection } from '~/types';
import { DEFAULT_BROMIDE_ASPECT } from '~/utils/aspect';
import { currentMembers } from '~/utils/members';
import { bromideCount, buildGrid, collectionStats } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';
import { formatReleaseDate, memberCountLabel } from './format';
import { EmptyState, FlatGridView, MemberGridTable, MemberSections } from './CollectionGridViews';
import { CollectionProgressControls } from './CollectionProgressControls';

interface CollectionDetailProps {
  catalog: Catalog;
  collection: Collection;
  ownership: Record<string, number>;
  mounted: boolean;
  toggle: (id: string) => void;
  setCount: (id: string, n: number) => void;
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
  mounted,
  toggle,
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
  const compact = accountPreference
    ? (view.compact ?? isNarrow)
    : (deviceCompactByCollection?.[collection.id] ?? view.compact ?? isNarrow);
  const effectiveByMember = byMember || isNarrow;
  const gridCellMin = view.gridCellMin;
  const grid = useMemo(
    () => buildGrid(catalog, collection, view.size),
    [catalog, collection, view.size]
  );
  const sizeGrids = useMemo(
    () => (grid.hasSizes ? grid.sizes : [undefined]).map((s) => buildGrid(catalog, collection, s)),
    [catalog, collection, grid.hasSizes, grid.sizes]
  );
  const setMissingOnly = (missingOnly: boolean) => setView((prev) => ({ ...prev, missingOnly }));
  const setByMember = (byMember: boolean) => setView((prev) => ({ ...prev, byMember }));
  const setCompact = (compact: boolean) => {
    if (accountPreference) setView((prev) => ({ ...prev, compact }));
    else {
      setDeviceCompactByCollection((prev) => ({ ...prev, [collection.id]: compact }));
    }
  };
  const setGridCellMin = (gridCellMin: number) => setView((prev) => ({ ...prev, gridCellMin }));
  const directImageEdit = isAdmin;
  const canSubmitImage = isAdmin || Boolean(profile);
  const [pendingDelete, setPendingDelete] = useState<CollectionPendingDelete | null>(null);

  const pickImage = async (bromide: Bromide, file: File) => {
    try {
      await assignBromideImage(bromide, file, { adminEdit: isAdmin, profile });
      toast({
        title: isAdmin ? '画像を登録しました' : '画像を投稿しました（承認待ち）',
        type: 'success'
      });
    } catch {
      toast({
        title: isAdmin ? '画像の登録に失敗しました' : '画像の投稿に失敗しました',
        type: 'error'
      });
    }
  };

  const adminEdit = isAdmin && editMode;
  const isMixed = collection.kind === 'mixed';
  const [editTarget, setEditTarget] = useState<CollectionEditTarget | null>(null);
  const [addNo, setAddNo] = useState(1);

  const sameCard = (it: BromideSpec, target: Bromide) =>
    it.memberId === target.memberId &&
    it.no === target.no &&
    (it.size ?? null) === (target.size ?? null);

  const updateItems = (items: BromideSpec[]) => {
    return catalogActions.upsertCollection({
      ...collection,
      items,
      slots: buildSlotsFromItems(collection.id, items, collection)
    });
  };
  const retagItem = async (target: Bromide, memberId: string | null) => {
    if (memberId === target.memberId) return;
    const clash = (collection.items ?? []).some(
      (it) =>
        it.memberId === memberId &&
        it.no === target.no &&
        (it.size ?? null) === (target.size ?? null)
    );
    if (clash) {
      toast({ title: '同じ番号のカードがすでにあります', type: 'error' });
      return;
    }
    const saved = await updateItems(
      (collection.items ?? []).map((it) => (sameCard(it, target) ? { ...it, memberId } : it))
    );
    toast({
      title: saved ? 'メンバーを変更しました' : '保存できませんでした',
      type: saved ? 'success' : 'error'
    });
  };
  const doRemoveItem = async (target: Bromide) => {
    const saved = await updateItems((collection.items ?? []).filter((it) => !sameCard(it, target)));
    toast({
      title: saved ? 'カードを削除しました' : '削除できませんでした',
      type: saved ? 'success' : 'error'
    });
  };
  const addItem = async (memberId: string | null, no: number) => {
    if ((collection.items ?? []).some((it) => it.memberId === memberId && it.no === no)) {
      toast({ title: 'すでに追加済みです', type: 'error' });
      return;
    }
    const saved = await updateItems([
      ...(collection.items ?? []),
      { memberId, no, size: null, aspect: DEFAULT_BROMIDE_ASPECT }
    ]);
    toast({
      title: saved ? 'カードを追加しました' : '保存できませんでした',
      type: saved ? 'success' : 'error'
    });
  };
  const doRemoveImage = async (target: Bromide) => {
    const saved = await catalogActions.setBromideImage(target.id, null);
    if (saved) await deleteBromideImage(target.imageUrl);
    toast({
      title: saved ? '画像を削除しました' : '画像の削除に失敗しました',
      type: saved ? 'success' : 'error'
    });
  };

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
  const isComplete = mounted && stats.percent === 100;

  const countOf = (bromide: Bromide) => bromideCount(ownership, bromide);
  const copyMissingList = async () => {
    const missing = catalog.bromides.filter(
      (bromide) => bromide.collectionId === collection.id && countOf(bromide) === 0
    );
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
  const shouldShow = (bromide?: Bromide) =>
    !missingOnly || !mounted || (bromide ? countOf(bromide) === 0 : true);

  const renderGrid = (g: ReturnType<typeof buildGrid>) => {
    const memberVisible =
      g.kind !== 'member_grid' ||
      g.numbers.some((no) =>
        g.members.some((m) => {
          const b = g.cell(m.id, no);
          return b ? shouldShow(b) : false;
        })
      );
    if (g.kind === 'member_grid') {
      if (!memberVisible) return <EmptyState missingOnly={missingOnly} />;
      const Comp = effectiveByMember || g.members.length <= 1 ? MemberSections : MemberGridTable;
      return (
        <Comp
          ownership={ownership}
          toggle={toggle}
          setCount={setCount}
          shouldShow={shouldShow}
          adminEdit={adminEdit}
          imageEdit={isAdmin}
          canPickImage={canSubmitImage}
          pickImage={pickImage}
          removeImage={(b) => setPendingDelete({ kind: 'image', bromide: b })}
          gridCellMin={gridCellMin}
          compact={compact}
          grid={g}
        />
      );
    }
    return (
      <FlatGridView
        catalog={catalog}
        bromides={g.bromides}
        ownership={ownership}
        toggle={toggle}
        setCount={setCount}
        shouldShow={shouldShow}
        adminEdit={adminEdit}
        imageEdit={isAdmin}
        canPickImage={canSubmitImage}
        pickImage={pickImage}
        removeImage={(b) => setPendingDelete({ kind: 'image', bromide: b })}
        gridCellMin={gridCellMin}
        compact={compact}
        onEditItem={
          adminEdit && isMixed ? (b) => setEditTarget({ mode: 'retag', bromide: b }) : undefined
        }
        onRemoveItem={
          adminEdit && isMixed ? (b) => setPendingDelete({ kind: 'card', bromide: b }) : undefined
        }
        onAddCard={
          adminEdit && isMixed
            ? () => {
                setAddNo(1);
                setEditTarget({ mode: 'add' });
              }
            : undefined
        }
      />
    );
  };

  return (
    <Stack gap="4">
      <Stack gap="3">
        <Link
          href={toAppUrl('/collections')}
          display="inline-flex"
          gap="1.5"
          alignItems="center"
          w="fit-content"
          color="fg.muted"
          fontSize="sm"
          _hover={{ color: 'accent.text', textDecoration: 'none' }}
        >
          <FaArrowLeft size={12} />
          コレクション一覧
        </Link>

        <Stack gap="2">
          <HStack gap="3" justifyContent="space-between" alignItems="start" flexWrap="wrap">
            <HStack
              flex={{ base: '1 1 100%', md: '1 1 60%' }}
              gap="2"
              alignItems="center"
              minW="0"
              flexWrap="wrap"
            >
              <Heading
                as="h1"
                textStyle="display"
                fontSize={{ base: '2xl', md: '3xl' }}
                lineHeight="1.35"
              >
                {collection.title}
              </Heading>
              {isComplete ? (
                <Badge size="sm" variant="solid" colorPalette="green">
                  コンプ
                </Badge>
              ) : null}
            </HStack>
            <HStack gap="1.5" flexWrap="wrap">
              <Button
                size="sm"
                variant="solid"
                onClick={() => {
                  if (!profile) {
                    toast({
                      title: adminEdit
                        ? '画像登録にはログインが必要です'
                        : '画像投稿にはログインが必要です',
                      type: 'error'
                    });
                    return;
                  }
                  setPhotoTargetId(null);
                  setPhotoOpen(true);
                }}
                colorPalette="accent"
              >
                <FaPlus />
                画像を追加
              </Button>
              {isAdmin ? (
                <>
                  <Button asChild size="sm" variant="outline">
                    <Link href={toAppUrl(`/admin?collection=${collection.id}`)}>
                      <FaGear />
                      コレクション編集
                    </Link>
                  </Button>
                  <Button
                    size="sm"
                    variant={editMode ? 'solid' : 'outline'}
                    onClick={() => setEditMode((v) => !v)}
                  >
                    {editMode ? <FaCheck /> : <FaPenToSquare />}
                    {editMode ? '画像管理を終了' : '画像を管理'}
                  </Button>
                </>
              ) : null}
            </HStack>
          </HStack>
          {adminEdit ? (
            <Text color="accent.text" fontSize="xs">
              画像ボタンで登録・差し替え、ゴミ箱で画像削除できます。
              {isMixed
                ? ' カード本体タップでメンバー変更、× でカード削除、末尾の「＋」で追加できます。'
                : ''}
            </Text>
          ) : null}
          {collection.description ? (
            <Text color="fg.muted" fontSize="sm">
              {collection.description}
            </Text>
          ) : null}
          <HStack gap="3" color="fg.subtle" fontSize="xs" flexWrap="wrap">
            {date ? <Text fontSize="xs">{date}</Text> : null}
            {memberCountLabel(collection) ? (
              <Text fontSize="xs">{memberCountLabel(collection)}</Text>
            ) : null}
          </HStack>
        </Stack>
      </Stack>

      <CollectionProgressControls
        collectionId={collection.id}
        stats={stats}
        mounted={mounted}
        missingOnly={missingOnly}
        onMissingOnlyChange={setMissingOnly}
        byMember={byMember}
        showByMember={grid.kind === 'member_grid' && grid.members.length > 1}
        onByMemberChange={setByMember}
        gridCellMin={gridCellMin}
        onGridCellMinChange={setGridCellMin}
        compact={compact}
        onCompactChange={setCompact}
        onCopyMissingList={copyMissingList}
      />

      {sizeGrids.length > 1
        ? sizeGrids.map((g) => {
            const s = collectionStats(catalog, collection.id, ownership, g.size);
            return (
              <Stack key={g.size ?? 'one'} gap="2">
                <HStack
                  gap="2"
                  alignItems="baseline"
                  borderColor="board.border"
                  borderTopWidth="1px"
                  pt="2.5"
                >
                  <Heading fontSize="md">{g.size}</Heading>
                  {mounted ? (
                    <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
                      {s.owned}/{s.total}・{s.percent}%
                    </Text>
                  ) : null}
                </HStack>
                {renderGrid(g)}
              </Stack>
            );
          })
        : renderGrid(sizeGrids[0])}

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
        onRemoveImage={doRemoveImage}
        onRemoveCard={doRemoveItem}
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
