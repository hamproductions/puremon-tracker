import { FaPenToSquare, FaTrash } from 'react-icons/fa6';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Table } from '~/components/ui/table';
import { Text } from '~/components/ui/text';
import { seedCatalog } from '~/data/catalog';
import { formatReleaseDate, memberCountLabel } from '~/components/collection/format';
import type { Catalog, Collection } from '~/types';

const SEED_IDS = new Set(seedCatalog.collections.map((collection) => collection.id));

export function CollectionEditorCollectionTable({
  catalog,
  editing,
  dialogOpen,
  onEdit,
  onDelete
}: {
  catalog: Catalog;
  editing: Collection | null;
  dialogOpen: boolean;
  onEdit: (collection: Collection) => void;
  onDelete: (collection: Collection) => void;
}) {
  return (
    <Box
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      bgColor="board.panelSolid"
      overflowX="auto"
    >
      <Table.Root minW="760px">
        <Table.Head>
          <Table.Row>
            <Table.Header>タイトル</Table.Header>
            <Table.Header>発売日</Table.Header>
            <Table.Header>対象</Table.Header>
            <Table.Header>番号/点数</Table.Header>
            <Table.Header>サイズ</Table.Header>
            <Table.Header>総枚数</Table.Header>
            <Table.Header>状態</Table.Header>
            <Table.Header textAlign="right">操作</Table.Header>
          </Table.Row>
        </Table.Head>
        <Table.Body>
          {catalog.collections.map((collection) => {
            const custom = !SEED_IDS.has(collection.id);
            const active = editing?.id === collection.id && dialogOpen;
            const total = catalog.bromides.filter(
              (bromide) => bromide.collectionId === collection.id
            ).length;
            return (
              <Table.Row key={collection.id} bgColor={active ? 'accent.subtle' : undefined}>
                <Table.Cell>
                  <Stack gap="0.5" minW="180px">
                    <Text fontSize="sm" fontWeight="bold" truncate>
                      {collection.title}
                    </Text>
                    {collection.description ? (
                      <Text color="fg.muted" fontSize="xs" truncate>
                        {collection.description}
                      </Text>
                    ) : null}
                  </Stack>
                </Table.Cell>
                <Table.Cell>
                  <Text color="fg.muted" fontSize="sm" whiteSpace="nowrap">
                    {formatReleaseDate(collection.releaseDate) ?? '未設定'}
                  </Text>
                </Table.Cell>
                <Table.Cell>
                  <Text fontSize="sm" whiteSpace="nowrap">
                    {memberCountLabel(collection) ?? '集合'}
                  </Text>
                </Table.Cell>
                <Table.Cell>
                  <Text fontSize="sm" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
                    {collection.kind === 'mixed'
                      ? `${collection.items?.length ?? 0}点`
                      : `番号${collection.numbers.length}種`}
                  </Text>
                </Table.Cell>
                <Table.Cell>
                  <Text color="fg.muted" fontSize="sm" whiteSpace="nowrap">
                    {collection.sizes?.length ? collection.sizes.join(', ') : 'なし'}
                  </Text>
                </Table.Cell>
                <Table.Cell>
                  <Text fontSize="sm" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
                    {total}枚
                  </Text>
                </Table.Cell>
                <Table.Cell>
                  <Badge size="sm" variant={custom ? 'outline' : 'subtle'} colorPalette="amber">
                    {custom ? 'カスタム' : '初期データ'}
                  </Badge>
                </Table.Cell>
                <Table.Cell>
                  <HStack gap="1" justifyContent="flex-end">
                    <Button size="sm" variant="outline" onClick={() => onEdit(collection)}>
                      <FaPenToSquare />
                      編集
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onDelete(collection)}
                      colorPalette="red"
                    >
                      <FaTrash />
                      削除
                    </Button>
                  </HStack>
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}
