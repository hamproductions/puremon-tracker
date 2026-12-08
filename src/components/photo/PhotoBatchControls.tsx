import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import type { Bromide, Catalog, Collection } from '~/types';
import { bromideLabel } from '~/utils/stats';
import { currentMembers } from '~/utils/members';
import { PhotoSelect } from './PhotoSelect';

export function PhotoBatchControls({
  catalog,
  collection,
  allTargets,
  targets,
  size,
  memberId,
  missingOnly,
  startId,
  pendingCount,
  disabled,
  adminEdit,
  onSizeChange,
  onMemberChange,
  onMissingChange,
  onStartChange,
  onAssignInOrder,
  onChooseMultiple,
  onChooseSplit,
  onDropFiles
}: {
  catalog: Catalog;
  collection: Collection;
  allTargets: Bromide[];
  targets: Bromide[];
  size: string;
  memberId: string;
  missingOnly: boolean;
  startId: string;
  pendingCount: number;
  disabled: boolean;
  adminEdit: boolean;
  onSizeChange: (value: string) => void;
  onMemberChange: (value: string) => void;
  onMissingChange: (value: boolean) => void;
  onStartChange: (value: string) => void;
  onAssignInOrder: () => void;
  onChooseMultiple: () => void;
  onChooseSplit: () => void;
  onDropFiles: (files: FileList) => void;
}) {
  const options = (items: Bromide[]) =>
    items.map((target) => ({ value: target.id, label: bromideLabel(catalog, target) }));
  const memberOptions = [
    { value: '', label: '全員・集合' },
    ...currentMembers(catalog.members)
      .filter((member) => allTargets.some((target) => target.memberId === member.id))
      .map((member) => ({ value: member.id, label: member.name }))
  ];

  return (
    <>
      <Grid gap="3" columns={{ base: 2, md: 4 }}>
        {collection.sizes?.length ? (
          <PhotoSelect
            label="サイズ"
            value={size}
            options={[
              { value: '', label: 'すべて' },
              ...collection.sizes.map((value) => ({ value, label: value }))
            ]}
            onChange={onSizeChange}
            disabled={disabled}
          />
        ) : null}
        <PhotoSelect
          label="メンバー"
          value={memberId}
          options={memberOptions}
          onChange={onMemberChange}
          disabled={disabled}
        />
        {adminEdit ? (
          <PhotoSelect
            label="登録対象"
            value={missingOnly ? 'missing' : 'all'}
            options={[
              { value: 'missing', label: '画像がない枠のみ' },
              { value: 'all', label: '既存画像も差し替える' }
            ]}
            onChange={(value) => onMissingChange(value === 'missing')}
            disabled={disabled}
          />
        ) : null}
        <PhotoSelect
          label="割り当て開始位置"
          value={targets.some((target) => target.id === startId) ? startId : (targets[0]?.id ?? '')}
          options={options(targets)}
          onChange={onStartChange}
          disabled={disabled || !targets.length}
        />
      </Grid>
      {pendingCount > 0 ? (
        <Button
          type="button"
          variant="outline"
          onClick={onAssignInOrder}
          disabled={disabled || !targets.length}
          alignSelf="start"
          minH="11"
        >
          この条件でまとめて割り当て
        </Button>
      ) : null}
      <Box
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled) onDropFiles(event.dataTransfer.files);
        }}
        borderColor="board.border"
        borderRadius="lg"
        borderWidth="1px"
        minW="0"
        p="4"
        borderStyle="dashed"
      >
        <Stack gap="3">
          <Stack gap="1" minW="0">
            <Text fontWeight="semibold">写真を追加</Text>
            <Text color="fg.muted" fontSize="sm">
              個別の写真をまとめて追加できます。カードを離して並べた写真から、1枚ずつ切り出すこともできます。
            </Text>
          </Stack>
          <HStack gap="2" flexWrap="wrap">
            <Button
              type="button"
              variant="outline"
              onClick={onChooseMultiple}
              disabled={disabled || !targets.length}
              minH="11"
            >
              写真を複数選ぶ
            </Button>
            <Button
              type="button"
              onClick={onChooseSplit}
              disabled={disabled || !targets.length}
              minH="11"
            >
              1枚から切り出す
            </Button>
          </HStack>
        </Stack>
      </Box>
    </>
  );
}
