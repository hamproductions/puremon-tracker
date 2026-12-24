import { buildSlotsFromItems } from '~/components/admin/CollectionEditor';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { catalogActions } from '~/hooks/useCatalog';
import { assignBromideImage } from '~/lib/assignImage';
import { deleteBromideImage } from '~/lib/storage';
import type { Bromide, BromideSpec, Collection } from '~/types';
import { DEFAULT_BROMIDE_ASPECT } from '~/utils/aspect';

export function useCollectionEditing(collection: Collection) {
  const { isAdmin, profile } = useAuth();
  const { toast } = useToaster();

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
  const removeItem = async (target: Bromide) => {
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
  const removeImage = async (target: Bromide) => {
    const saved = await catalogActions.setBromideImage(target.id, null);
    if (saved) await deleteBromideImage(target.imageUrl);
    toast({
      title: saved ? '画像を削除しました' : '画像の削除に失敗しました',
      type: saved ? 'success' : 'error'
    });
  };

  return { pickImage, retagItem, addItem, removeItem, removeImage };
}
