import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { CollectionItemMemberSelect } from '~/components/admin/CollectionItemMemberSelect';
import { Button } from '~/components/ui/button';
import { Table } from '~/components/ui/table';
import { Text } from '~/components/ui/text';
import type { Member } from '~/types';
import { DEFAULT_BROMIDE_ASPECT } from '~/utils/aspect';
import {
  LANDSCAPE_ASPECT,
  isLandscape,
  type CollectionEditorActions,
  type FormState,
  type SortState
} from './collectionEditorModel';
import { SortHeader, Toggle } from './CollectionEditorControls';
import { GROUP_VALUE } from './collectionEditorSlots';

type ItemTableActions = Pick<
  CollectionEditorActions,
  | 'addRows'
  | 'applyToSelected'
  | 'deleteSelected'
  | 'dropItem'
  | 'endDrag'
  | 'removeItem'
  | 'sortItems'
  | 'startDrag'
  | 'toggleSelect'
  | 'toggleSelectAll'
  | 'updateItem'
>;

export function CollectionEditorItemTable({
  form,
  selected,
  sort,
  selectableMembers,
  memberById,
  bulkMemberOpen,
  onBulkMemberOpenChange,
  actions
}: {
  form: FormState;
  selected: Set<number>;
  sort: SortState | null;
  selectableMembers: Member[];
  memberById: ReadonlyMap<string, Member>;
  bulkMemberOpen: boolean;
  onBulkMemberOpenChange: (open: boolean) => void;
  actions: ItemTableActions;
}) {
  return (
    <>
      <HStack
        gap="2"
        alignItems="center"
        borderColor="board.border"
        borderTopWidth="1px"
        py="2"
        px="3"
        flexWrap="wrap"
      >
        <Button size="xs" variant="outline" onClick={() => actions.addRows(10)}>
          ＋10行
        </Button>
        <Box w="1px" h="4" bgColor="board.border" />
        {selected.size > 0 ? (
          <>
            <Text color="accent.text" fontSize="xs" fontWeight="bold">
              {selected.size}件選択中
            </Text>
            <Box position="relative">
              <Button
                size="xs"
                variant="outline"
                onClick={() => onBulkMemberOpenChange(!bulkMemberOpen)}
              >
                メンバーを一括変更 ▾
              </Button>
              {bulkMemberOpen ? (
                <Stack
                  zIndex="10"
                  position="absolute"
                  top="full"
                  left="0"
                  gap="0.5"
                  borderColor="board.border"
                  borderRadius="lg"
                  borderWidth="1px"
                  minW="36"
                  maxH="56"
                  mt="1"
                  p="1"
                  bgColor="bg.default"
                  boxShadow="lg"
                  overflowY="auto"
                >
                  {[...selectableMembers, null].map((member) => {
                    const memberId = member?.id ?? null;
                    return (
                      <HStack
                        as="button"
                        key={memberId ?? GROUP_VALUE}
                        onClick={() => {
                          actions.applyToSelected({ memberId });
                          onBulkMemberOpenChange(false);
                        }}
                        cursor="pointer"
                        gap="1.5"
                        borderRadius="md"
                        py="1"
                        px="2"
                        _hover={{ bgColor: 'bg.muted' }}
                      >
                        <Box
                          style={{ backgroundColor: member?.color ?? '#cbd5e1' }}
                          flexShrink="0"
                          borderRadius="full"
                          w="2"
                          h="2"
                        />
                        <Text fontSize="xs">{member ? member.name : '集合'}</Text>
                      </HStack>
                    );
                  })}
                </Stack>
              ) : null}
            </Box>
            <Button
              size="xs"
              variant="outline"
              onClick={() => actions.applyToSelected({ size: 'L' })}
            >
              サイズ L
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => actions.applyToSelected({ size: '2L' })}
            >
              サイズ 2L
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => actions.applyToSelected({ aspect: DEFAULT_BROMIDE_ASPECT })}
            >
              向き 縦
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => actions.applyToSelected({ aspect: LANDSCAPE_ASPECT })}
            >
              向き 横
            </Button>
            <Button size="xs" variant="ghost" onClick={actions.deleteSelected} colorPalette="red">
              選択を削除
            </Button>
          </>
        ) : (
          <Text color="fg.subtle" fontSize="xs">
            行を選択すると一括操作できます
          </Text>
        )}
        <Text ml="auto" color="fg.muted" fontSize="xs">
          全{' '}
          <styled.b color="fg.default" fontVariantNumeric="tabular-nums">
            {form.items.length}
          </styled.b>{' '}
          枚
        </Text>
      </HStack>

      <Box borderColor="board.border" borderTopWidth="1px" minW="0" maxH="280px" overflow="auto">
        <Table.Root size="sm" minW="520px">
          <Table.Head>
            <Table.Row>
              <Table.Header w="9" textAlign="center">
                <styled.input
                  type="checkbox"
                  checked={form.items.length > 0 && selected.size === form.items.length}
                  onChange={actions.toggleSelectAll}
                  cursor="pointer"
                />
              </Table.Header>
              <Table.Header w="7" />
              <SortHeader
                label="メンバー"
                active={sort?.key === 'member'}
                onClick={() => actions.sortItems('member')}
              />
              <SortHeader
                label="番号"
                active={sort?.key === 'no'}
                onClick={() => actions.sortItems('no')}
                w="20"
              />
              <SortHeader
                label="サイズ"
                active={sort?.key === 'size'}
                onClick={() => actions.sortItems('size')}
                w="24"
              />
              <Table.Header w="28">向き</Table.Header>
              <Table.Header w="9" />
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {form.items.map((item, index) => {
              const member = item.memberId ? memberById.get(item.memberId) : undefined;
              const isSelected = selected.has(index);
              return (
                <Table.Row
                  key={`${item.memberId ?? GROUP_VALUE}:${item.no}:${item.size ?? ''}:${index}`}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => actions.dropItem(index)}
                  bgColor={isSelected ? 'accent.subtle' : undefined}
                >
                  <Table.Cell textAlign="center">
                    <styled.input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => actions.toggleSelect(index)}
                      cursor="pointer"
                    />
                  </Table.Cell>
                  <Table.Cell
                    draggable
                    onDragStart={() => actions.startDrag(index)}
                    onDragEnd={actions.endDrag}
                    cursor="grab"
                    color="fg.subtle"
                    textAlign="center"
                  >
                    ⋮⋮
                  </Table.Cell>
                  <Table.Cell>
                    <CollectionItemMemberSelect
                      member={member}
                      memberId={item.memberId}
                      members={selectableMembers}
                      groupValue={GROUP_VALUE}
                      onChange={(memberId) => actions.updateItem(index, { memberId })}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <styled.input
                      type="number"
                      min={1}
                      value={item.no}
                      onChange={(event) =>
                        actions.updateItem(index, {
                          no: Math.max(1, Math.round(Number(event.target.value) || 1))
                        })
                      }
                      outline="none"
                      borderColor="border.default"
                      borderRadius="md"
                      borderWidth="1px"
                      w="14"
                      py="1"
                      px="2"
                      color="fg.default"
                      fontSize="xs"
                      fontVariantNumeric="tabular-nums"
                      textAlign="right"
                      bgColor="bg.default"
                      _focus={{ borderColor: 'accent.default' }}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <Toggle
                      options={[
                        { value: 'L', label: 'L', on: item.size === 'L' },
                        { value: '2L', label: '2L', on: item.size === '2L' }
                      ]}
                      onToggle={(value) =>
                        actions.updateItem(index, { size: item.size === value ? null : value })
                      }
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <Toggle
                      single
                      orientation
                      options={[
                        { value: 'p', label: '縦', on: !isLandscape(item.aspect) },
                        { value: 'l', label: '横', on: isLandscape(item.aspect) }
                      ]}
                      onToggle={(value) =>
                        actions.updateItem(index, {
                          aspect: value === 'l' ? LANDSCAPE_ASPECT : DEFAULT_BROMIDE_ASPECT
                        })
                      }
                    />
                  </Table.Cell>
                  <Table.Cell textAlign="center">
                    <styled.button
                      type="button"
                      aria-label="削除"
                      onClick={() => actions.removeItem(index)}
                      cursor="pointer"
                      color="fg.subtle"
                      fontSize="xs"
                      _hover={{ color: 'red.10' }}
                    >
                      ✕
                    </styled.button>
                  </Table.Cell>
                </Table.Row>
              );
            })}
            {form.items.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={7}>
                  <Text py="4" color="fg.subtle" fontSize="xs" textAlign="center">
                    「登録枠を作成」または「＋10行」でカードを追加してください
                  </Text>
                </Table.Cell>
              </Table.Row>
            ) : null}
          </Table.Body>
        </Table.Root>
      </Box>
    </>
  );
}
