import { HStack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import type { BatchPhoto } from './photoTypes';

export function PhotoBatchFooter({
  photos,
  pendingCount,
  savedCount,
  detectingCount,
  working,
  adminEdit,
  disabled,
  onUpload,
  onCancel,
  onClose
}: {
  photos: BatchPhoto[];
  pendingCount: number;
  savedCount: number;
  detectingCount: number;
  working: boolean;
  adminEdit: boolean;
  disabled: boolean;
  onUpload: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  return (
    <HStack
      gap="3"
      justifyContent="space-between"
      borderColor="board.border"
      borderTopWidth="1px"
      minW="0"
      p="4"
      bgColor="board.panelSolid"
      flexWrap="wrap"
    >
      <Text role="status" fontSize="sm">
        {working
          ? `アップロード ${photos.filter((photo) => photo.uploadedUrl).length} / ${photos.length}枚`
          : `${photos.length}枚選択 · ${savedCount}枚${adminEdit ? '登録済み' : '投稿済み（承認待ち）'}${detectingCount ? ` · ${detectingCount}枚処理中` : ''}`}
      </Text>
      {working ? (
        <Button type="button" variant="outline" onClick={onCancel} minH="11">
          現在の1枚のアップロード完了後に停止
        </Button>
      ) : pendingCount ? (
        <Button type="button" onClick={onUpload} disabled={disabled} minH="11">
          {pendingCount}枚をまとめて{adminEdit ? '登録' : '投稿'}
        </Button>
      ) : (
        <Button type="button" onClick={onClose} minH="11">
          {savedCount ? '完了' : '閉じる'}
        </Button>
      )}
    </HStack>
  );
}
