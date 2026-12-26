import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import type { Collection } from '~/types';
import type { PendingSave } from './collectionEditorModel';

export function CollectionEditorConfirmDialogs({
  pendingDelete,
  pendingSeed,
  pendingSave,
  itemCount,
  onDeleteOpenChange,
  onConfirmDelete,
  onSeedOpenChange,
  onConfirmSeed,
  onSaveOpenChange,
  onConfirmSave
}: {
  pendingDelete: Collection | null;
  pendingSeed: boolean;
  pendingSave: PendingSave | null;
  itemCount: number;
  onDeleteOpenChange: (open: boolean) => void;
  onConfirmDelete: () => void;
  onSeedOpenChange: (open: boolean) => void;
  onConfirmSeed: () => void;
  onSaveOpenChange: (open: boolean) => void;
  onConfirmSave: () => void;
}) {
  return (
    <>
      <ConfirmDialog
        open={pendingDelete !== null}
        options={{
          title: 'コレクションを削除しますか？',
          description: `「${pendingDelete?.title}」を削除します。登録画像と、全ユーザーの所持枚数も消えます。この操作は取り消せません。`,
          confirmLabel: '削除する',
          destructive: true
        }}
        onOpenChange={onDeleteOpenChange}
        onConfirm={onConfirmDelete}
      />
      <ConfirmDialog
        open={pendingSeed}
        options={{
          title: '登録枠を作り直しますか？',
          description: `現在の${itemCount}件を破棄して作り直します。手動の編集は失われます。`,
          confirmLabel: '作り直す',
          destructive: true
        }}
        onOpenChange={onSeedOpenChange}
        onConfirm={onConfirmSeed}
      />
      <ConfirmDialog
        open={pendingSave !== null}
        options={{
          title: 'カードが枠から外れます',
          description: `この設定変更で${pendingSave?.orphaned}枚のカード（画像あり${pendingSave?.orphanedImages}枚）が枠から外れます。全ユーザーの所持枚数も外れる場合があります。続行しますか？`,
          confirmLabel: '続行する',
          destructive: true
        }}
        onOpenChange={onSaveOpenChange}
        onConfirm={onConfirmSave}
      />
    </>
  );
}
