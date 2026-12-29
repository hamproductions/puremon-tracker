import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FaArrowRotateRight, FaXmark } from 'react-icons/fa6';
import { HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Disclosure } from '~/components/ui/disclosure';
import { FilterChip } from '~/components/ui/filter-chip';
import { Metadata } from '~/components/layout/Metadata';
import { Text } from '~/components/ui/text';
import { ComingEvents, OtherEvents } from '~/features/events/EventLists';
import { EventScopePicker } from '~/features/events/EventScopePicker';
import { isInScope, isMedia, splitByDay } from '~/features/events/events';
import { useEventScope } from '~/features/events/useEventScope';
import { useGroupEvents } from '~/features/events/useGroupEvents';
import {
  EMPTY_FILTERS,
  matchesEvent,
  matchesFilters,
  readFilters,
  serializeFilters,
  type PerformanceFilters
} from '~/features/performances/archiveFilters';
import { PerformanceArchive } from '~/features/performances/PerformanceArchive';
import {
  PerformanceSearch,
  type PerformanceSearchOption
} from '~/features/performances/PerformanceSearch';
import {
  EVENT_FORMAT_LABELS,
  ORGANIZER_ROLE_LABELS,
  getMonthOptions,
  getOccasionLabel,
  normalizePerformanceSearch,
  getPublishedPerformances
} from '~/features/performances/format';
import {
  PerformancePageHeading,
  PerformancePanel,
  PerformanceSelect as NativeSelect,
  PerformanceState,
  StatsLink
} from '~/features/performances/components';
import { useAttendanceToggle } from '~/features/attendance/useAttendanceToggle';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import { usePerformanceUrlState } from '~/features/performances/usePerformanceUrlState';
import type { EventFormat, OrganizerRole, PerformanceCatalog } from '~/types/performance';

const ROLES: OrganizerRole[] = ['host', 'cohost', 'guest'];
const ARCHIVE_SCROLL_KEY = 'performance-archive-scroll';
const ARCHIVE_YEARS_KEY = 'performance-archive-years';

function readOpenedYears(): number[] {
  try {
    const years: unknown = JSON.parse(sessionStorage.getItem(ARCHIVE_YEARS_KEY) ?? '[]');
    return Array.isArray(years) ? years.filter((year) => typeof year === 'number') : [];
  } catch {
    return [];
  }
}

function focusFilters(form: HTMLFormElement | null) {
  requestAnimationFrame(() =>
    (
      form?.querySelector<HTMLElement>('[role=group] button') ??
      form?.querySelector<HTMLElement>('input')
    )?.focus()
  );
}

export default function Page() {
  const catalogQuery = usePerformanceCatalog();
  const { attended, toggle, loading: attendanceLoading } = useAttendanceToggle();
  const [filters, setFilters, filtersReady] = usePerformanceUrlState(readFilters);
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(filters.role || filters.occasion));
  const catalog = catalogQuery.data;
  const today = usePerformanceToday();
  const [scope, chooseScope] = useEventScope();
  const shownScope = useDeferredValue(scope);
  const [openedYears, setOpenedYears] = useState<number[]>([]);
  useEffect(() => setOpenedYears(readOpenedYears()), []);
  // The field and the buttons answer at once; the list follows.
  const shownFilters = useDeferredValue(filters);
  const query = normalizePerformanceSearch(shownFilters.query);
  const hasEventFilter = !shownFilters.format && !shownFilters.role && !shownFilters.occasion;
  const monthYear = Number(shownFilters.month.slice(0, 4));
  const group = useGroupEvents({
    years: monthYear ? [...openedYears, monthYear] : openedYears,
    all: Boolean(query) && hasEventFilter
  });
  const openYear = (year: number) => {
    const next = [...new Set([...openedYears, year])];
    setOpenedYears(next);
    sessionStorage.setItem(ARCHIVE_YEARS_KEY, JSON.stringify(next));
    if (group.failed) group.retry();
  };
  const filtered = useMemo(
    () => (catalog ? matchesFilters(catalog, shownFilters) : []),
    [catalog, shownFilters]
  );
  const { coming, past } = useMemo(
    () =>
      splitByDay(
        group.events.filter(
          (event) => isInScope(event.kind, shownScope) && matchesEvent(event, shownFilters, query)
        ),
        today
      ),
    [shownFilters, group.events, query, shownScope, today]
  );
  const performances = shownScope === 'other' ? [] : filtered;
  const pendingYears =
    shownScope === 'other' || shownFilters.month || query || !hasEventFilter
      ? []
      : group.olderYears
          .filter(({ year }) => !group.isLoaded(year))
          .map(({ year, lives, media }) => ({
            year,
            lives,
            media: shownScope === 'all' ? media : 0
          }))
          .filter(({ lives, media }) => lives + media > 0);
  const months = useMemo(
    () =>
      [
        ...new Set([
          ...(catalog ? getMonthOptions(catalog) : []),
          ...group.events.map((event) => event.date.slice(0, 7)),
          ...group.olderYears.flatMap(({ year, months: list }) =>
            list.map((month) => `${year}-${String(month).padStart(2, '0')}`)
          )
        ])
      ].sort((a, b) => b.localeCompare(a)),
    [catalog, group.events, group.olderYears]
  );
  const visibleEvents = [...coming, ...past];
  const eventCount =
    visibleEvents.filter((event) => query || !isMedia(event.kind)).length +
    pendingYears.reduce((sum, { lives }) => sum + lives, 0);
  const formatCounts = useMemo(() => {
    if (!catalog) return [];
    const eventById = new Map(catalog.events.map((event) => [event.id, event]));
    const counts = new Map<EventFormat, number>();
    for (const performance of matchesFilters(catalog, { ...shownFilters, format: '' })) {
      const format = eventById.get(performance.eventId)?.format;
      if (format && format !== 'unknown') counts.set(format, (counts.get(format) ?? 0) + 1);
    }
    const available = new Set(
      getPublishedPerformances(catalog).map(
        (performance) => eventById.get(performance.eventId)?.format
      )
    );
    return (['taiban', 'oneman', 'twoman', 'other'] as EventFormat[])
      .filter((format) => available.has(format))
      .map((format) => [format, counts.get(format) ?? 0] as const);
  }, [catalog, shownFilters]);
  const occasions = useMemo(
    () => (catalog ? [...new Set(catalog.events.flatMap((event) => event.occasions))].sort() : []),
    [catalog]
  );
  const songSuggestions = useMemo(() => {
    if (!catalog) return [];
    return catalog.songs
      .map<PerformanceSearchOption>((song) => ({
        value: song.title,
        label: song.title,
        detail: [song.reading, ...song.aliases].filter(Boolean).join(' · '),
        searchText: [song.title, song.reading, ...song.aliases].filter(Boolean).join(' ')
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ja'));
  }, [catalog]);
  const queryString = serializeFilters(filters);
  const activeFilters = (
    [
      ['query', filters.query && `「${filters.query}」`],
      ['month', filters.month.replace('-', '/')],
      ['format', EVENT_FORMAT_LABELS[filters.format as EventFormat]],
      ['role', ORGANIZER_ROLE_LABELS[filters.role as OrganizerRole]],
      ['occasion', filters.occasion && (getOccasionLabel(filters.occasion) || filters.occasion)]
    ] as [keyof PerformanceFilters, string | undefined][]
  ).flatMap(([key, label]) => (label ? [{ key, label }] : []));

  useEffect(() => {
    if (!filtersReady) return;
    const params = new URLSearchParams(window.location.search);
    for (const key of ['q', 'month', 'format', 'role', 'occasion']) params.delete(key);
    const next = new URLSearchParams(queryString);
    next.forEach((value, key) => params.set(key, value));
    const suffix = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${suffix ? `?${suffix}` : ''}${window.location.hash}`
    );
  }, [queryString, filtersReady]);

  useEffect(() => {
    if (filtersReady && (filters.role || filters.occasion)) setAdvancedOpen(true);
  }, [filtersReady, filters.role, filters.occasion]);

  useEffect(() => {
    if (!catalogQuery.data || !filtersReady || window.location.hash) return;
    const savedPosition = sessionStorage.getItem(ARCHIVE_SCROLL_KEY);
    if (savedPosition === null) return;
    sessionStorage.removeItem(ARCHIVE_SCROLL_KEY);
    requestAnimationFrame(() => window.scrollTo({ top: Number(savedPosition) }));
  }, [catalogQuery.data, filtersReady]);

  const update = (key: keyof PerformanceFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };
  const clear = () => setFilters(EMPTY_FILTERS);
  const marks = { attended, disabled: attendanceLoading, onToggle: toggle };
  const rememberScroll = () => sessionStorage.setItem(ARCHIVE_SCROLL_KEY, String(window.scrollY));

  return (
    <Stack gap="4">
      <Metadata
        title="ライブ・イベント"
        description="ピュアリーモンスターのライブとイベントの日程、セットリスト。"
        helmet
      />
      <HStack gap="3" justifyContent="space-between" alignItems="center">
        <PerformancePageHeading title="ライブ・イベント" />
        <HStack gap="4" flexShrink="0">
          <Text
            role="status"
            aria-live="polite"
            color="fg.muted"
            fontSize="sm"
            fontVariantNumeric="tabular-nums"
            textAlign="right"
          >
            {catalogQuery.isPending
              ? '読み込み中'
              : catalogQuery.isLoadingError
                ? '読み込めません'
                : group.events.length === 0
                  ? `${performances.length}公演`
                  : `${(performances.length + eventCount).toLocaleString('ja-JP')}件`}
            {group.events.length > 0 && performances.length > 0 ? (
              <styled.span display="block" fontSize="xs">
                セトリ{performances.length}公演
              </styled.span>
            ) : null}
          </Text>
          <StatsLink />
        </HStack>
      </HStack>

      <PerformancePanel>
        <Stack as="form" onSubmit={(event) => event.preventDefault()} gap="2">
          {group.events.length > 0 ? (
            <EventScopePicker
              scope={scope}
              onChange={(next) => {
                chooseScope(next);
                if (next === 'other')
                  setFilters((current) => ({ ...current, format: '', role: '', occasion: '' }));
              }}
            />
          ) : null}
          <HStack gap="2" alignItems="end">
            <Stack flex="2 1 0" minW="0">
              <PerformanceSearch
                label="公演・会場・曲"
                ariaLabel="公演名・会場・曲名で検索"
                value={filters.query}
                onChange={(query) => update('query', query)}
                options={songSuggestions}
                placeholder="検索"
              />
            </Stack>
            <Stack flex="1 1 0" minW="28">
              <NativeSelect
                label="月"
                value={filters.month}
                onChange={(value) => update('month', value)}
              >
                <option value="">全期間</option>
                {months.map((month) => (
                  <option key={month} value={month}>
                    {month.replace('-', '/')}
                  </option>
                ))}
              </NativeSelect>
            </Stack>
          </HStack>

          {formatCounts.length > 0 && scope !== 'other' ? (
            <HStack as="nav" aria-label="公演の絞り込み" gap="1.5" py="0.5" flexWrap="wrap">
              <FilterChip
                active={!filters.format && !filters.occasion}
                onClick={() => setFilters((current) => ({ ...current, format: '', occasion: '' }))}
              >
                すべて
              </FilterChip>
              <FilterChip
                active={filters.occasion === 'regular'}
                onClick={() => update('occasion', filters.occasion === 'regular' ? '' : 'regular')}
              >
                定期公演
              </FilterChip>
              <FilterChip
                active={filters.occasion === 'release event'}
                onClick={() =>
                  update('occasion', filters.occasion === 'release event' ? '' : 'release event')
                }
              >
                リリース
              </FilterChip>
              {formatCounts.map(([format, count]) => (
                <FilterChip
                  key={format}
                  active={filters.format === format}
                  count={count}
                  onClick={() => update('format', filters.format === format ? '' : format)}
                >
                  {EVENT_FORMAT_LABELS[format]}
                </FilterChip>
              ))}
            </HStack>
          ) : null}

          {queryString ? (
            <HStack role="group" aria-label="適用中の条件" gap="1.5" flexWrap="wrap">
              {activeFilters.map(({ key, label }) => (
                <Button
                  key={key}
                  type="button"
                  variant="subtle"
                  size="sm"
                  aria-label={`${label}を解除`}
                  onClick={(event) => {
                    update(key, '');
                    focusFilters(event.currentTarget.form);
                  }}
                  minH="11"
                >
                  {label} <FaXmark aria-hidden />
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(event) => {
                  clear();
                  focusFilters(event.currentTarget.form);
                }}
                minH="11"
              >
                条件をクリア
              </Button>
            </HStack>
          ) : null}

          {(occasions.length > 0 || ROLES.length > 0) && scope !== 'other' ? (
            <Disclosure
              title="ほかの条件"
              divider={false}
              open={advancedOpen}
              onToggle={setAdvancedOpen}
            >
              <HStack gap="2.5" alignItems="end" flexWrap="wrap">
                <NativeSelect
                  label="主催区分"
                  value={filters.role}
                  onChange={(value) => update('role', value)}
                >
                  <option value="">すべて</option>
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ORGANIZER_ROLE_LABELS[role]}
                    </option>
                  ))}
                </NativeSelect>
                {occasions.length > 0 ? (
                  <NativeSelect
                    label="公演タグ"
                    value={filters.occasion}
                    onChange={(value) => update('occasion', value)}
                  >
                    <option value="">すべて</option>
                    {occasions.map((occasion) => (
                      <option key={occasion} value={occasion}>
                        {getOccasionLabel(occasion) || occasion}
                      </option>
                    ))}
                  </NativeSelect>
                ) : null}
              </HStack>
            </Disclosure>
          ) : null}
        </Stack>
      </PerformancePanel>

      {catalogQuery.isPending ? (
        <PerformanceState title="セットリストを読み込んでいます" />
      ) : catalogQuery.isLoadingError ? (
        <PerformanceState
          title="セットリストを読み込めませんでした"
          description="もう一度お試しください。"
        >
          <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
            <FaArrowRotateRight />
            再読み込み
          </Button>
        </PerformanceState>
      ) : (
        <>
          <ComingEvents events={coming} today={today} marks={marks} onOpen={rememberScroll} />
          {shownScope === 'other' ? (
            <OtherEvents
              events={past}
              olderYears={query || filters.month ? [] : group.olderYears}
              isLoaded={group.isLoaded}
              loading={group.loading}
              marks={marks}
              onOpenYear={openYear}
              onOpen={rememberScroll}
            />
          ) : performances.length + past.length + pendingYears.length > 0 ? (
            <PerformanceArchive
              catalog={catalog as PerformanceCatalog}
              performances={performances}
              events={past}
              pendingYears={pendingYears}
              openedYears={openedYears}
              loadingYears={group.loading}
              onOpenYear={openYear}
              queryString={serializeFilters(shownFilters)}
              attended={attended}
              attendanceLoading={attendanceLoading}
              onToggleAttended={toggle}
              onOpenPerformance={rememberScroll}
            />
          ) : null}
          {group.loading && (query || filters.month) ? (
            <PerformanceState title="過去の年も探しています" />
          ) : performances.length + visibleEvents.length + pendingYears.length === 0 ? (
            <PerformanceState
              title={
                queryString ? '条件に合う予定はありません' : '公開されたセットリストはありません'
              }
            >
              {queryString ? (
                <Button variant="outline" onClick={clear}>
                  条件をクリア
                </Button>
              ) : null}
            </PerformanceState>
          ) : null}
        </>
      )}
    </Stack>
  );
}
