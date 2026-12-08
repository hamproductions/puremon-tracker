import { HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import type { Collection } from '~/types';

export function PhotoBatchHeader({
  collection,
  disabled,
  onClose
}: {
  collection: Collection;
  disabled: boolean;
  onClose: () => void;
}) {
  return (
    <HStack
      gap="3"
      justifyContent="space-between"
      borderColor="board.border"
      borderBottomWidth="1px"
      minW="0"
      p="4"
    >
      <Stack gap="1" minW="0">
        <Dialog.Title asChild>
          <Heading fontSize="lg">写真をまとめて追加</Heading>
        </Dialog.Title>
        <Dialog.Description asChild>
          <Text color="fg.muted" fontSize="sm" overflowWrap="anywhere">
            {collection.title}
          </Text>
        </Dialog.Description>
      </Stack>
      <Button type="button" variant="ghost" onClick={onClose} disabled={disabled} minH="11">
        閉じる
      </Button>
    </HStack>
  );
}
