import { Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import type { BatchPhoto, PhotoOption } from './photoTypes';
import { PhotoSelect } from './PhotoSelect';

export function PhotoBatchList({
  photos,
  targetOptions,
  selectedId,
  duplicateIds,
  disabled,
  adminEdit,
  onSelect,
  onTargetChange,
  onExclude
}: {
  photos: BatchPhoto[];
  targetOptions: PhotoOption[];
  selectedId: string | null;
  duplicateIds: Set<string>;
  disabled: boolean;
  adminEdit: boolean;
  onSelect: (id: string) => void;
  onTargetChange: (id: string, targetId: string) => void;
  onExclude: (id: string) => void;
}) {
  return (
    <Grid gap="3" columns={{ base: 2, sm: 3, md: 5 }}>
      {photos.map((photo, index) => (
        <Stack
          key={photo.id}
          data-photo-status={photo.status}
          gap="2"
          borderColor={
            photo.status === 'error' || !photo.targetId || duplicateIds.has(photo.targetId)
              ? 'red.7'
              : photo.id === selectedId
                ? 'accent.default'
                : 'board.border'
          }
          borderRadius="lg"
          borderWidth="1px"
          minW="0"
          p="2"
          bgColor="board.panelSolid"
        >
          <styled.button
            type="button"
            aria-label={`${index + 1}枚目の切り抜きを調整`}
            disabled={disabled || photo.status === 'detecting' || photo.status === 'saved'}
            onClick={() => onSelect(photo.id)}
            cursor="pointer"
            w="full"
          >
            <styled.img
              src={photo.preview}
              alt={photo.file.name}
              objectFit="contain"
              w="full"
              h="36"
              bgColor="board.canvas"
            />
          </styled.button>
          <Text fontSize="xs" truncate>
            {index + 1}. {photo.file.name}
          </Text>
          <PhotoSelect
            label={`${index + 1}枚目の登録先`}
            value={photo.targetId}
            options={[{ value: '', label: '登録先を選択' }, ...targetOptions]}
            disabled={disabled || photo.status === 'saved'}
            onChange={(targetId) => onTargetChange(photo.id, targetId)}
          />
          <Text
            role={photo.error ? 'alert' : undefined}
            color={photo.error || photo.status === 'error' ? 'red.11' : 'fg.muted'}
            fontSize="xs"
            overflowWrap="anywhere"
          >
            {photo.status === 'saved'
              ? adminEdit
                ? '登録済み'
                : '投稿済み（承認待ち）'
              : photo.status === 'uploading'
                ? 'アップロード中'
                : photo.status === 'detecting'
                  ? '自動切り抜き中'
                  : photo.error ||
                    (photo.mode === 'none'
                      ? '元画像を使用'
                      : photo.mode === 'corners'
                        ? '外枠を切り抜き'
                        : '手動で切り抜き')}
          </Text>
          <HStack gap="1" justifyContent="space-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || photo.status === 'detecting' || photo.status === 'saved'}
              onClick={() => onSelect(photo.id)}
              minH="11"
            >
              調整
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || photo.status === 'detecting' || photo.status === 'saved'}
              onClick={() => onExclude(photo.id)}
              minH="11"
            >
              除外
            </Button>
          </HStack>
        </Stack>
      ))}
    </Grid>
  );
}
