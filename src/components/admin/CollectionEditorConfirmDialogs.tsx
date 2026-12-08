import { HStack, Stack } from 'styled-system/jsx';
import { FaTrash } from 'react-icons/fa6';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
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
      <Dialog.Root
        open={pendingDelete !== null}
        onOpenChange={(event) => onDeleteOpenChange(event.open)}
        lazyMount
        unmountOnExit
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="sm" p="6">
            <Stack gap="4">
              <Stack gap="1">
                <Dialog.Title asChild>
                  <Heading fontSize="lg">コレクションを削除しますか？</Heading>
                </Dialog.Title>
                <Dialog.Description asChild>
                  <Text color="fg.muted" fontSize="sm">
                    「{pendingDelete?.title}」を削除します。この操作は取り消せません。
                  </Text>
                </Dialog.Description>
              </Stack>
              <HStack gap="2" justifyContent="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline">キャンセル</Button>
                </Dialog.CloseTrigger>
                <Button onClick={onConfirmDelete} colorPalette="red">
                  <FaTrash />
                  削除する
                </Button>
              </HStack>
            </Stack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      <Dialog.Root
        open={pendingSeed}
        onOpenChange={(event) => onSeedOpenChange(event.open)}
        lazyMount
        unmountOnExit
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="sm" p="6">
            <Stack gap="4">
              <Stack gap="1">
                <Dialog.Title asChild>
                  <Heading fontSize="lg">登録枠を作り直しますか？</Heading>
                </Dialog.Title>
                <Dialog.Description asChild>
                  <Text color="fg.muted" fontSize="sm">
                    現在の{itemCount}件を破棄して作り直します。手動の編集は失われます。
                  </Text>
                </Dialog.Description>
              </Stack>
              <HStack gap="2" justifyContent="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline">キャンセル</Button>
                </Dialog.CloseTrigger>
                <Button onClick={onConfirmSeed} colorPalette="red">
                  作り直す
                </Button>
              </HStack>
            </Stack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      <Dialog.Root
        open={pendingSave !== null}
        onOpenChange={(event) => onSaveOpenChange(event.open)}
        lazyMount
        unmountOnExit
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="sm" p="6">
            <Stack gap="4">
              <Stack gap="1">
                <Dialog.Title asChild>
                  <Heading fontSize="lg">登録済み画像が枠から外れます</Heading>
                </Dialog.Title>
                <Dialog.Description asChild>
                  <Text color="fg.muted" fontSize="sm">
                    この設定変更で{pendingSave?.orphaned}
                    枚の登録済み画像が現在の枠から切り離されます。所持データも切り離される可能性があります。続行しますか？
                  </Text>
                </Dialog.Description>
              </Stack>
              <HStack gap="2" justifyContent="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline">キャンセル</Button>
                </Dialog.CloseTrigger>
                <Button onClick={onConfirmSave} colorPalette="red">
                  続行する
                </Button>
              </HStack>
            </Stack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>
    </>
  );
}
