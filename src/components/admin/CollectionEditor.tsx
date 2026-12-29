import { useEffect, useMemo, useRef, useState } from 'react';
import { FaPlus } from 'react-icons/fa6';
import { HStack, Stack } from 'styled-system/jsx';
import { CollectionEditorCollectionTable } from '~/components/admin/CollectionEditorCollectionTable';
import { CollectionEditorConfirmDialogs } from '~/components/admin/CollectionEditorConfirmDialogs';
import { CollectionEditorFormDialog } from '~/components/admin/CollectionEditorFormDialog';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import { useToaster } from '~/context/ToasterContext';
import { catalogActions } from '~/hooks/useCatalog';
import { buildBromides } from '~/data/catalog';
import type { BromideSpec, Catalog, Collection } from '~/types';
import { DEFAULT_BROMIDE_ASPECT } from '~/utils/aspect';
import { currentMembers } from '~/utils/members';
import {
  buildSlotsFromItems,
  loadItems,
  orphanedBromides,
  slugify,
  unique
} from './collectionEditorSlots';
import {
  emptyForm,
  LANDSCAPE_ASPECT,
  type CollectionEditorActions,
  type FormState,
  type PendingSave,
  type SortKey,
  type SortState
} from './collectionEditorModel';

export { buildSlotsFromItems, buildStableSlots, orphanedBromides } from './collectionEditorSlots';

export function CollectionEditor({
  catalog,
  initialCollectionId
}: {
  catalog: Catalog;
  initialCollectionId?: string | null;
}) {
  const { toast } = useToaster();
  const selectableMembers = useMemo(() => currentMembers(catalog.members), [catalog.members]);
  const [editing, setEditing] = useState<Collection | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Collection | null>(null);
  const [pendingSeed, setPendingSeed] = useState(false);
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(selectableMembers));
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [sort, setSort] = useState<SortState | null>(null);
  const [bulkMemberOpen, setBulkMemberOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const dragIndex = useRef<number | null>(null);
  const filledFor = useRef<Collection | null>(null);
  const openedLink = useRef<string | null>(null);

  useEffect(() => {
    // The cards may be fetched again while somebody types, and that must not touch the form.
    if (dialogOpen && filledFor.current === editing) return;
    filledFor.current = editing;
    if (editing) {
      setForm({
        title: editing.title,
        description: editing.description ?? '',
        releaseDate: editing.releaseDate ?? '',
        kind: editing.kind,
        memberIds: new Set(
          editing.memberIds.length
            ? editing.memberIds
            : selectableMembers.map((member) => member.id)
        ),
        count: editing.numbers.length || 1,
        seedL: (editing.sizes ?? []).includes('L'),
        seed2L: (editing.sizes ?? []).includes('2L'),
        seedLandscape: false,
        items: loadItems(buildBromides(editing))
      });
    } else {
      setForm(emptyForm(selectableMembers));
    }
    setSelected(new Set());
    setSort(null);
  }, [editing, dialogOpen, selectableMembers]);

  useEffect(() => {
    if (!initialCollectionId || openedLink.current === initialCollectionId) return;
    const target = catalog.collections.find((collection) => collection.id === initialCollectionId);
    if (!target) return;
    openedLink.current = initialCollectionId;
    setEditing(target);
    setDialogOpen(true);
  }, [initialCollectionId, catalog.collections]);

  const patch = (values: Partial<FormState>) => setForm((previous) => ({ ...previous, ...values }));
  const memberById = useMemo(
    () => new Map(catalog.members.map((member) => [member.id, member] as const)),
    [catalog.members]
  );
  const memberOrder = useMemo(
    () => new Map(catalog.members.map((member, index) => [member.id, index])),
    [catalog.members]
  );
  const setItems = (next: BromideSpec[] | ((previous: BromideSpec[]) => BromideSpec[])) =>
    setForm((previous) => ({
      ...previous,
      items: typeof next === 'function' ? next(previous.items) : next
    }));
  const updateItem = (index: number, values: Partial<BromideSpec>) =>
    setItems((items) =>
      items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...values } : item))
    );
  const removeItem = (index: number) => {
    setItems((items) => items.filter((_, itemIndex) => itemIndex !== index));
    setSelected(new Set());
  };

  const seedGrid = () => {
    setPendingSeed(false);
    const members: (string | null)[] =
      form.kind === 'member_grid'
        ? selectableMembers
            .filter((member) => form.memberIds.has(member.id))
            .map((member) => member.id)
        : [null];
    if (members.length === 0) {
      toast({ title: 'メンバーを選んでください', type: 'error' });
      return;
    }
    const sizes = [form.seedL ? 'L' : null, form.seed2L ? '2L' : null].filter(
      (size): size is string => size !== null
    );
    const sizeList: (string | null)[] = sizes.length > 0 ? sizes : [null];
    const aspect = form.seedLandscape ? LANDSCAPE_ASPECT : DEFAULT_BROMIDE_ASPECT;
    const count = Math.max(1, form.count);
    const items: BromideSpec[] = [];
    for (const memberId of members) {
      for (let no = 1; no <= count; no += 1) {
        for (const size of sizeList) items.push({ memberId, no, size, aspect });
      }
    }
    setForm((previous) => ({ ...previous, items }));
    setSelected(new Set());
    toast({ title: `${items.length}枚の登録枠を作成しました`, type: 'success' });
  };

  const addRows = (count: number) => {
    setItems((items) => [
      ...items,
      ...Array.from({ length: count }, (_, index) => ({
        memberId: null,
        no: items.length + 1 + index,
        size: form.seedL ? 'L' : form.seed2L ? '2L' : null,
        aspect: DEFAULT_BROMIDE_ASPECT
      }))
    ]);
  };

  const sortItems = (key: SortKey) => {
    setForm((previous) => {
      const dir: 1 | -1 = sort?.key === key && sort.dir === 1 ? -1 : 1;
      setSort({ key, dir });
      const rank = (item: BromideSpec): number | string => {
        if (key === 'member') return item.memberId ? (memberOrder.get(item.memberId) ?? 999) : 1000;
        if (key === 'size') return item.size === 'L' ? 0 : item.size === '2L' ? 1 : 2;
        return item.no;
      };
      const items = [...previous.items].sort((first, second) => {
        const firstRank = rank(first);
        const secondRank = rank(second);
        if (firstRank < secondRank) return -1 * dir;
        if (firstRank > secondRank) return 1 * dir;
        return (first.no - second.no) * dir;
      });
      return { ...previous, items };
    });
    setSelected(new Set());
  };

  const reorder = (from: number, to: number) => {
    if (from === to) return;
    setItems((items) => {
      const next = [...items];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setSelected(new Set());
  };
  const startDrag = (index: number) => {
    dragIndex.current = index;
  };
  const dropItem = (index: number) => {
    if (dragIndex.current !== null) reorder(dragIndex.current, index);
    dragIndex.current = null;
  };
  const endDrag = () => {
    dragIndex.current = null;
  };
  const toggleSelect = (index: number) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  const toggleSelectAll = () =>
    setSelected((previous) =>
      previous.size === form.items.length ? new Set() : new Set(form.items.map((_, index) => index))
    );
  const applyToSelected = (values: Partial<BromideSpec>) => {
    if (selected.size === 0) return;
    setItems((items) =>
      items.map((item, index) => (selected.has(index) ? { ...item, ...values } : item))
    );
  };
  const deleteSelected = () => {
    if (selected.size === 0) return;
    setItems((items) => items.filter((_, index) => !selected.has(index)));
    setSelected(new Set());
  };

  const canSave = form.title.trim().length > 0 && form.items.length > 0;
  const commitSave = async (collection: Collection) => {
    setPendingSave(null);
    setSaving(true);
    const saved = await catalogActions.upsertCollection(collection).catch(() => false);
    setSaving(false);
    if (!saved) {
      toast({ title: '保存できませんでした', type: 'error' });
      return;
    }
    toast({ title: editing ? '更新しました' : '作成しました', type: 'success' });
    setEditing(null);
    setDialogOpen(false);
    setForm(emptyForm(selectableMembers));
  };
  const save = () => {
    if (!canSave) return;
    const id = editing?.id ?? `${slugify(form.title)}-${Date.now().toString(36)}`;
    const items = form.items.map((item) => ({
      ...item,
      size: item.size ?? null
    }));
    const slots = buildSlotsFromItems(id, items, editing);
    const memberIds = unique(
      items.map((item) => item.memberId).filter((memberId): memberId is string => Boolean(memberId))
    );
    const numbers = [...new Set(items.map((item) => item.no))].sort(
      (first, second) => first - second
    );
    const sizes = unique(
      items.map((item) => item.size).filter((size): size is string => Boolean(size))
    );
    const collection: Collection = {
      id,
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      releaseDate: form.releaseDate || undefined,
      kind: form.kind,
      memberIds,
      numbers,
      sizes: sizes.length > 0 ? sizes : undefined,
      items,
      slots,
      createdAt: editing?.createdAt ?? new Date().toISOString()
    };
    const orphaned = editing
      ? orphanedBromides(
          catalog.bromides.filter((bromide) => bromide.collectionId === editing.id),
          slots
        )
      : [];
    if (orphaned.length > 0) {
      setPendingSave({
        collection,
        orphaned: orphaned.length,
        orphanedImages: orphaned.filter((bromide) => bromide.imageUrl).length
      });
      return;
    }
    void commitSave(collection);
  };
  const remove = async (collection: Collection) => {
    const deleted = await catalogActions.deleteCollection(collection.id).catch(() => false);
    if (!deleted) {
      toast({ title: '削除できませんでした', type: 'error' });
      return;
    }
    setEditing((current) => (current?.id === collection.id ? null : current));
    toast({ title: '削除しました', type: 'success' });
  };
  const confirmDelete = () => {
    if (pendingDelete) void remove(pendingDelete);
    setPendingDelete(null);
  };
  const startCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const startEdit = (collection: Collection) => {
    setEditing(collection);
    setDialogOpen(true);
  };
  const actions: CollectionEditorActions = {
    patch,
    seedGrid,
    addRows,
    sortItems,
    startDrag,
    dropItem,
    endDrag,
    toggleSelect,
    toggleSelectAll,
    applyToSelected,
    deleteSelected,
    updateItem,
    removeItem,
    save
  };

  return (
    <Stack gap="4">
      <HStack justifyContent="space-between" alignItems="center" flexWrap="wrap">
        <Text color="fg.muted" fontSize="sm">
          画像は各コレクションの「画像を管理」から登録します。
        </Text>
        <Button onClick={startCreate}>
          <FaPlus />
          新規作成
        </Button>
      </HStack>

      <CollectionEditorCollectionTable
        catalog={catalog}
        editing={editing}
        dialogOpen={dialogOpen}
        onEdit={startEdit}
        onDelete={(collection) => setPendingDelete(collection)}
      />
      <CollectionEditorFormDialog
        open={dialogOpen}
        editing={editing}
        form={form}
        selected={selected}
        sort={sort}
        selectableMembers={selectableMembers}
        memberById={memberById}
        bulkMemberOpen={bulkMemberOpen}
        canSave={canSave && !saving}
        onOpenChange={(open) => {
          if (saving) return;
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
        onSwitchToCreate={() => {
          if (!saving) setEditing(null);
        }}
        onRequestSeed={() => setPendingSeed(true)}
        onBulkMemberOpenChange={setBulkMemberOpen}
        actions={actions}
      />
      <CollectionEditorConfirmDialogs
        pendingDelete={pendingDelete}
        pendingSeed={pendingSeed}
        pendingSave={pendingSave}
        itemCount={form.items.length}
        onDeleteOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirmDelete={confirmDelete}
        onSeedOpenChange={(open) => {
          if (!open) setPendingSeed(false);
        }}
        onConfirmSeed={seedGrid}
        onSaveOpenChange={(open) => {
          if (!open) setPendingSave(null);
        }}
        onConfirmSave={() => {
          if (pendingSave) void commitSave(pendingSave.collection);
        }}
      />
    </Stack>
  );
}
