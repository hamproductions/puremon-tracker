import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { FaCheck, FaPlus } from 'react-icons/fa6';
import { CollectionEditorItemTable } from '~/components/admin/CollectionEditorItemTable';
import { CurrentMemberSelector } from '~/components/admin/CurrentMemberSelector';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Heading } from '~/components/ui/heading';
import { Input } from '~/components/ui/input';
import { LabeledField } from '~/components/ui/labeled-field';
import { NumberInput } from '~/components/ui/number-input';
import { Text } from '~/components/ui/text';
import { Textarea } from '~/components/ui/textarea';
import type { Collection, Member } from '~/types';
import type { CollectionEditorActions, FormState, SortState } from './collectionEditorModel';
import { PRESETS } from './collectionEditorModel';
import { Segment, Toggle } from './CollectionEditorControls';

export function CollectionEditorFormDialog({
  open,
  editing,
  form,
  selected,
  sort,
  selectableMembers,
  memberById,
  bulkMemberOpen,
  canSave,
  onOpenChange,
  onSwitchToCreate,
  onRequestSeed,
  onBulkMemberOpenChange,
  actions
}: {
  open: boolean;
  editing: Collection | null;
  form: FormState;
  selected: Set<number>;
  sort: SortState | null;
  selectableMembers: Member[];
  memberById: ReadonlyMap<string, Member>;
  bulkMemberOpen: boolean;
  canSave: boolean;
  onOpenChange: (open: boolean) => void;
  onSwitchToCreate: () => void;
  onRequestSeed: () => void;
  onBulkMemberOpenChange: (open: boolean) => void;
  actions: CollectionEditorActions;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(event) => onOpenChange(event.open)}
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content w="full" minW="0" maxW="720px" maxH="90vh" p="4" overflowY="auto">
          <Stack gap="4" minW="0">
            <HStack justifyContent="space-between" alignItems="center">
              <Heading as="h2" fontSize="lg">
                {editing ? 'コレクションを編集' : '新規コレクション'}
              </Heading>
              {editing ? (
                <Button size="sm" variant="ghost" onClick={onSwitchToCreate}>
                  新規作成へ
                </Button>
              ) : null}
            </HStack>

            <LabeledField label="タイトル">
              {(id) => (
                <Input
                  id={id}
                  value={form.title}
                  onChange={(event) => actions.patch({ title: event.target.value })}
                  placeholder="2025 夏フェス ブロマイド"
                />
              )}
            </LabeledField>

            <LabeledField label="説明">
              {(id) => (
                <Textarea
                  id={id}
                  value={form.description}
                  onChange={(event) => actions.patch({ description: event.target.value })}
                  placeholder="会場限定ランダムブロマイド（全○種）"
                  rows={2}
                  outline="none"
                  borderColor="border.default"
                  borderRadius="l2"
                  borderWidth="1px"
                  py="2"
                  px="3"
                />
              )}
            </LabeledField>

            <Grid gap="3" columns={{ base: 1, sm: 2 }}>
              <LabeledField label="発売日">
                {(id) => (
                  <Input
                    id={id}
                    type="date"
                    value={form.releaseDate}
                    onChange={(event) => actions.patch({ releaseDate: event.target.value })}
                  />
                )}
              </LabeledField>
            </Grid>

            <Stack
              gap="0"
              borderColor="board.border"
              borderRadius="xl"
              borderWidth="1px"
              overflow="hidden"
            >
              <Text px="3" pt="2.5" color="fg.muted" fontSize="xs" fontWeight="bold">
                カード構成
              </Text>

              <Stack gap="2.5" p="3">
                <HStack gap="2" alignItems="center" flexWrap="wrap">
                  <styled.span flex="none" w="20" color="fg.muted" fontSize="xs" fontWeight="bold">
                    登録形式
                  </styled.span>
                  <Segment
                    options={PRESETS}
                    value={form.kind}
                    onChange={(kind) => actions.patch({ kind })}
                  />
                </HStack>

                {form.kind === 'member_grid' ? (
                  <CurrentMemberSelector
                    members={selectableMembers}
                    selectedMemberIds={form.memberIds}
                    onChange={(memberIds) => actions.patch({ memberIds })}
                  />
                ) : null}

                <HStack gap="2" alignItems="center" flexWrap="wrap">
                  <styled.span flex="none" w="20" color="fg.muted" fontSize="xs" fontWeight="bold">
                    登録枠
                  </styled.span>
                  <Text color="fg.subtle" fontSize="xs">
                    番号数
                  </Text>
                  <Box w="20">
                    <NumberInput
                      value={String(form.count)}
                      min={1}
                      max={199}
                      onValueChange={(event) =>
                        actions.patch({ count: Math.max(1, Math.round(event.valueAsNumber || 1)) })
                      }
                    />
                  </Box>
                  <Text color="fg.subtle" fontSize="xs">
                    サイズ
                  </Text>
                  <Toggle
                    options={[
                      { value: 'L', label: 'L', on: form.seedL },
                      { value: '2L', label: '2L', on: form.seed2L }
                    ]}
                    onToggle={(value) =>
                      value === 'L'
                        ? actions.patch({ seedL: !form.seedL })
                        : actions.patch({ seed2L: !form.seed2L })
                    }
                  />
                  <Text color="fg.subtle" fontSize="xs">
                    向き
                  </Text>
                  <Toggle
                    single
                    options={[
                      { value: 'p', label: '縦', on: !form.seedLandscape },
                      { value: 'l', label: '横', on: form.seedLandscape }
                    ]}
                    onToggle={(value) => actions.patch({ seedLandscape: value === 'l' })}
                  />
                  <Button
                    size="sm"
                    onClick={() => (form.items.length > 0 ? onRequestSeed() : actions.seedGrid())}
                    variant="outline"
                    ml="auto"
                  >
                    登録枠を作成
                  </Button>
                </HStack>
              </Stack>

              <Text px="3" pb="2.5" color="fg.muted" fontSize="xs">
                選んだメンバー・番号・サイズで枠を作成します。画像は後から登録できます。
              </Text>

              <CollectionEditorItemTable
                form={form}
                selected={selected}
                sort={sort}
                selectableMembers={selectableMembers}
                memberById={memberById}
                bulkMemberOpen={bulkMemberOpen}
                onBulkMemberOpenChange={onBulkMemberOpenChange}
                actions={actions}
              />
            </Stack>

            <Button type="button" onClick={actions.save} disabled={!canSave}>
              {editing ? <FaCheck /> : <FaPlus />}
              {editing ? '更新する' : '作成する'}
            </Button>
          </Stack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
