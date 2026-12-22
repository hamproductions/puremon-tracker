import { useId, useState } from 'react';
import { HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Heading } from '~/components/ui/heading';
import { Input } from '~/components/ui/input';
import type { PerformanceEvent } from '~/types/performance';
import { EntityPicker } from './EntityPicker';

export function NewPerformanceDialog({
  open,
  events,
  onOpenChange,
  onCreate
}: {
  open: boolean;
  events: PerformanceEvent[];
  onOpenChange: (open: boolean) => void;
  onCreate: (event: PerformanceEvent, label: string) => void;
}) {
  const labelId = useId();
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [label, setLabel] = useState('');
  const selected = events.find((event) => event.id === eventIds[0]);
  const options = [...events]
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) || left.title.localeCompare(right.title, 'ja')
    )
    .map((event) => ({
      id: event.id,
      label: event.title,
      detail: [event.date, event.venueName].filter(Boolean).join(' · ')
    }));

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => onOpenChange(details.open)}
      onExitComplete={() => {
        setEventIds([]);
        setLabel('');
      }}
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content w="full" maxW="lg" mx="4" p="5" overflow="visible">
          <Stack gap="4">
            <Dialog.Title asChild>
              <Heading as="h2" fontSize="lg">
                既存イベントに公演枠を追加
              </Heading>
            </Dialog.Title>
            <EntityPicker
              label="イベント"
              placeholder="イベント名・日付・会場で検索"
              options={options}
              values={eventIds}
              onChange={setEventIds}
            />
            <Stack gap="1.5">
              <styled.label htmlFor={labelId} fontSize="sm" fontWeight="semibold">
                公演枠名
              </styled.label>
              <Input
                id={labelId}
                value={label}
                onChange={(event) => setLabel(event.currentTarget.value)}
                placeholder="昼公演 / メインステージ"
              />
            </Stack>
            <HStack gap="2" justifyContent="flex-end">
              <Dialog.CloseTrigger asChild>
                <Button type="button" variant="outline">
                  キャンセル
                </Button>
              </Dialog.CloseTrigger>
              <Button
                type="button"
                disabled={!selected}
                onClick={() => {
                  if (selected) onCreate(selected, label.trim());
                }}
              >
                公演枠を作成
              </Button>
            </HStack>
          </Stack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
