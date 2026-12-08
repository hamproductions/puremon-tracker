import { useRef } from 'react';
import { FaPenToSquare, FaTrash } from 'react-icons/fa6';
import { Box, HStack, Stack, Wrap, styled } from 'styled-system/jsx';
import type { Bromide, Member } from '~/types';
import { slotLabel } from '~/utils/stats';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';

export interface CollectionEditTarget {
  mode: 'retag' | 'add';
  bromide?: Bromide;
}

export interface CollectionPendingDelete {
  kind: 'image' | 'card';
  bromide: Bromide;
}

interface CollectionAdminDialogsProps {
  selectableMembers: Member[];
  editTarget: CollectionEditTarget | null;
  addNo: number;
  onAddNoChange: (no: number) => void;
  onEditTargetChange: (target: CollectionEditTarget | null) => void;
  onAddItem: (memberId: string | null, no: number) => void;
  onRetagItem: (target: Bromide, memberId: string | null) => void;
  pendingDelete: CollectionPendingDelete | null;
  onPendingDeleteChange: (target: CollectionPendingDelete | null) => void;
  onPickImage: (bromide: Bromide, file: File) => void | Promise<void>;
  onRemoveImage: (bromide: Bromide) => void | Promise<void>;
  onRemoveCard: (bromide: Bromide) => void;
}

export function CollectionAdminDialogs({
  selectableMembers,
  editTarget,
  addNo,
  onAddNoChange,
  onEditTargetChange,
  onAddItem,
  onRetagItem,
  pendingDelete,
  onPendingDeleteChange,
  onPickImage,
  onRemoveImage,
  onRemoveCard
}: CollectionAdminDialogsProps) {
  const reassignRef = useRef<HTMLInputElement>(null);
  const reassignTargetRef = useRef<Bromide | null>(null);

  return (
    <>
      <Dialog.Root
        open={editTarget !== null}
        onOpenChange={(e) => {
          if (!e.open) onEditTargetChange(null);
        }}
        lazyMount
        unmountOnExit
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="sm" p="5">
            <Stack gap="4">
              <Dialog.Title asChild>
                <Heading fontSize="lg">
                  {editTarget?.mode === 'add' ? 'カードを追加' : 'メンバーを変更'}
                </Heading>
              </Dialog.Title>
              {editTarget?.mode === 'add' ? (
                <HStack gap="2" alignItems="center">
                  <Text fontSize="sm" fontWeight="bold">
                    番号
                  </Text>
                  <styled.input
                    type="number"
                    min={1}
                    value={addNo}
                    onChange={(e) =>
                      onAddNoChange(Math.max(1, Math.round(Number(e.target.value) || 1)))
                    }
                    borderColor="border.default"
                    borderRadius="l2"
                    borderWidth="1px"
                    w="20"
                    py="1.5"
                    px="2.5"
                    fontSize="sm"
                  />
                </HStack>
              ) : null}
              <Text color="fg.muted" fontSize="xs">
                メンバーを選択してください
              </Text>
              <Wrap gap="1.5">
                {[...selectableMembers, null].map((m) => {
                  const memberId = m?.id ?? null;
                  const color = m?.color ?? '#FF5FA2';
                  return (
                    <styled.button
                      key={memberId ?? '__group__'}
                      type="button"
                      onClick={() => {
                        if (editTarget?.mode === 'add') onAddItem(memberId, addNo);
                        else if (editTarget?.bromide) onRetagItem(editTarget.bromide, memberId);
                        onEditTargetChange(null);
                      }}
                      cursor="pointer"
                      display="inline-flex"
                      gap="1.5"
                      alignItems="center"
                      borderColor="board.border"
                      borderRadius="full"
                      borderWidth="1px"
                      py="1.5"
                      px="3"
                      fontSize="sm"
                      fontWeight="medium"
                      bgColor="board.panel"
                      _hover={{ borderColor: 'accent.default', bgColor: 'bg.muted' }}
                    >
                      <Box style={{ backgroundColor: color }} borderRadius="full" w="2.5" h="2.5" />
                      {m ? m.name : '集合'}
                    </styled.button>
                  );
                })}
              </Wrap>
              <HStack justifyContent="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline" size="sm">
                    閉じる
                  </Button>
                </Dialog.CloseTrigger>
              </HStack>
            </Stack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      <styled.input
        ref={reassignRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          const target = reassignTargetRef.current;
          reassignTargetRef.current = null;
          if (file && target) void onPickImage(target, file);
        }}
        display="none"
      />

      <Dialog.Root
        open={pendingDelete !== null}
        onOpenChange={(e) => {
          if (!e.open) onPendingDeleteChange(null);
        }}
        lazyMount
        unmountOnExit
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="sm" p="5">
            <Stack gap="4">
              <Dialog.Title asChild>
                <Heading fontSize="lg">
                  {pendingDelete?.kind === 'image'
                    ? '画像を削除しますか？'
                    : 'カードを削除しますか？'}
                </Heading>
              </Dialog.Title>
              <Text color="fg.muted" fontSize="sm">
                {pendingDelete ? slotLabel(pendingDelete.bromide) : ''}
                {pendingDelete?.kind === 'card' ? ' — この操作は取り消せません。' : ''}
              </Text>
              <Stack gap="2">
                {pendingDelete?.kind === 'image' ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      reassignTargetRef.current = pendingDelete.bromide;
                      onPendingDeleteChange(null);
                      reassignRef.current?.click();
                    }}
                  >
                    <FaPenToSquare />
                    別の画像に差し替え
                  </Button>
                ) : null}
                <Button
                  onClick={() => {
                    if (!pendingDelete) return;
                    const { kind, bromide } = pendingDelete;
                    onPendingDeleteChange(null);
                    if (kind === 'image') void onRemoveImage(bromide);
                    else onRemoveCard(bromide);
                  }}
                  colorPalette="red"
                >
                  <FaTrash />
                  削除する
                </Button>
                <Dialog.CloseTrigger asChild>
                  <Button variant="ghost">キャンセル</Button>
                </Dialog.CloseTrigger>
              </Stack>
            </Stack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>
    </>
  );
}
