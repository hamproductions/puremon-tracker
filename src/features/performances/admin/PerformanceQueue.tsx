import { useMemo, useState, type ReactNode } from 'react';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import { PerformanceTag } from '~/features/performances/components';
import {
  formatDate,
  getPerformanceVenue,
  normalizePerformanceSearch
} from '~/features/performances/format';
import type {
  PerformanceAutomationJob,
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceRecord
} from '~/types/performance';
import { jobLabel } from './automationLabels';
import { PerformancePanel } from './PerformancePanel';

type QueueFilter = 'review' | 'upcoming' | 'published' | 'withdrawn';

export interface QueueItem {
  performance: PerformanceRecord;
  event?: PerformanceEvent;
  filter: QueueFilter;
}

const FILTERS: { value: QueueFilter; label: string; empty: string }[] = [
  { value: 'review', label: '要確認', empty: '確認が必要な下書きはありません。' },
  { value: 'upcoming', label: '開催予定', empty: '開催予定の下書きはありません。' },
  { value: 'published', label: '公開中', empty: '公開中の公演はありません。' },
  { value: 'withdrawn', label: '非公開', empty: '非公開にした公演はありません。' }
];

const FILTER_LABELS = Object.fromEntries(FILTERS.map(({ value, label }) => [value, label]));

export function queueItems(catalog: PerformanceCatalog): QueueItem[] {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  const events = new Map(catalog.events.map((event) => [event.id, event]));
  return catalog.performances
    .map((performance): QueueItem => {
      const event = events.get(performance.eventId);
      const filter =
        performance.status === 'published'
          ? 'published'
          : performance.status === 'unpublished'
            ? 'withdrawn'
            : (event?.date ?? '') > today
              ? 'upcoming'
              : 'review';
      return { performance, event, filter };
    })
    .sort((left, right) => {
      const order =
        FILTERS.findIndex(({ value }) => value === left.filter) -
        FILTERS.findIndex(({ value }) => value === right.filter);
      const dates = (left.event?.date ?? '').localeCompare(right.event?.date ?? '');
      return (
        order ||
        (left.filter === 'upcoming' ? dates : -dates) ||
        (left.event?.title ?? '').localeCompare(right.event?.title ?? '', 'ja') ||
        left.performance.label.localeCompare(right.performance.label, 'ja') ||
        left.performance.id.localeCompare(right.performance.id)
      );
    });
}

export function PerformanceQueue({
  items,
  jobs,
  selectedId,
  headerExtra,
  onSelect
}: {
  items: QueueItem[];
  jobs: PerformanceAutomationJob[];
  selectedId: string;
  headerExtra?: ReactNode;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<QueueFilter>(
    () => items.find(({ performance }) => performance.id === selectedId)?.filter ?? 'review'
  );
  const jobByPerformance = useMemo(
    () => new Map(jobs.map((job) => [job.performanceId, job])),
    [jobs]
  );
  const normalizedQuery = normalizePerformanceSearch(query);
  const visible = items.filter(({ performance, event, filter: itemFilter }) =>
    normalizedQuery
      ? normalizePerformanceSearch(
          [
            event?.title,
            performance.label,
            event?.date,
            event ? formatDate(event.date) : '',
            event ? getPerformanceVenue(performance, event) : ''
          ].join(' ')
        ).includes(normalizedQuery)
      : itemFilter === filter
  );

  function stateLabel({ performance, filter: itemFilter }: QueueItem) {
    if (performance.entries.length) return `${performance.entries.length}項目`;
    if (itemFilter === 'published' || itemFilter === 'withdrawn') return 'セットリストなし';
    const job = jobByPerformance.get(performance.id);
    return job ? jobLabel(job, false) : 'セットリスト未登録';
  }

  return (
    <PerformancePanel title="公演" headerExtra={headerExtra} contentGap="3">
      <Input
        type="search"
        aria-label="公演を検索"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        placeholder="イベント名・会場・日付で検索"
      />
      {normalizedQuery ? (
        <Text role="status" color="fg.muted" fontSize="xs">
          {visible.length}件
        </Text>
      ) : (
        <Grid gap="1" gridTemplateColumns="repeat(4, minmax(0, 1fr))">
          {FILTERS.map(({ value, label }) => (
            <styled.button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              cursor="pointer"
              borderRadius="lg"
              minH="12"
              color={filter === value ? 'accent.text' : 'fg.muted'}
              fontSize="xs"
              bgColor={filter === value ? 'accent.subtle' : 'transparent'}
              _hover={filter === value ? undefined : { bgColor: 'bg.muted' }}
            >
              <styled.span
                display="block"
                fontSize="sm"
                fontWeight="bold"
                fontVariantNumeric="tabular-nums"
              >
                {items.filter((item) => item.filter === value).length}
              </styled.span>
              {label}
            </styled.button>
          ))}
        </Grid>
      )}
      <Stack gap="0" minH="0" maxH={{ base: '60vh', xl: 'calc(100dvh - 24rem)' }} overflowY="auto">
        {visible.length === 0 ? (
          <Text py="3" color="fg.muted" fontSize="sm">
            {normalizedQuery
              ? '一致する公演がありません。'
              : FILTERS.find(({ value }) => value === filter)?.empty}
          </Text>
        ) : null}
        {visible.map((item, index) => {
          const { performance, event } = item;
          const selected = performance.id === selectedId;
          return (
            <styled.button
              key={performance.id}
              type="button"
              aria-current={selected ? 'true' : undefined}
              onClick={() => onSelect(performance.id)}
              cursor="pointer"
              flexShrink="0"
              borderColor="board.border"
              borderTopWidth={index === 0 ? '0' : '1px'}
              py="2.5"
              px="2"
              textAlign="left"
              bgColor={selected ? 'accent.subtle' : 'transparent'}
              _hover={selected ? undefined : { bgColor: 'bg.muted' }}
            >
              <Text color="fg.muted" fontSize="xs">
                {event?.date ? formatDate(event.date) : '日付未設定'}
              </Text>
              <Text fontSize="sm" fontWeight="semibold" lineClamp="2">
                {[event?.title, performance.label].filter(Boolean).join(' · ') || 'イベント未割当'}
              </Text>
              <HStack gap="2" justifyContent="space-between">
                <Text minW="0" color="fg.muted" fontSize="xs" lineClamp="1">
                  {stateLabel(item)}
                </Text>
                {normalizedQuery ? (
                  <Box flexShrink="0">
                    <PerformanceTag>{FILTER_LABELS[item.filter]}</PerformanceTag>
                  </Box>
                ) : null}
              </HStack>
            </styled.button>
          );
        })}
      </Stack>
    </PerformancePanel>
  );
}
