import { useEffect, useMemo, useState } from 'react';
import { FaArrowRotateRight, FaXmark } from 'react-icons/fa6';
import { HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Disclosure } from '~/components/ui/disclosure';
import { FilterChip } from '~/components/ui/filter-chip';
import { Metadata } from '~/components/layout/Metadata';
import { Text } from '~/components/ui/text';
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
  getPerformanceVenue,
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
import { usePerformanceUrlState } from '~/features/performances/usePerformanceUrlState';
import type { EventFormat, OrganizerRole, PerformanceCatalog } from '~/types/performance';

interface PerformanceFilters {
  query: string;
  month: string;
  format: string;
  role: string;
  occasion: string;
}

const EMPTY_FILTERS: PerformanceFilters = {
  query: '',
  month: '',
  format: '',
  role: '',
  occasion: ''
};

const ROLES: OrganizerRole[] = ['host', 'cohost', 'guest'];
const ARCHIVE_SCROLL_KEY = 'performance-archive-scroll';

function searchValue(search: Record<string, string | string[] | undefined>, key: string) {
  const value = search[key];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function readFilters(search: Record<string, string | string[] | undefined>): PerformanceFilters {
  return {
    query: searchValue(search, 'q'),
    month: searchValue(search, 'month'),
    format: searchValue(search, 'format'),
    role: searchValue(search, 'role'),
    occasion: searchValue(search, 'occasion')
  };
}

function serializeFilters(filters: PerformanceFilters) {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.month) params.set('month', filters.month);
  if (filters.format) params.set('format', filters.format);
  if (filters.role) params.set('role', filters.role);
  if (filters.occasion) params.set('occasion', filters.occasion);
  return params.toString();
}

function matchesFilters(catalog: PerformanceCatalog, filters: PerformanceFilters) {
  const query = normalizePerformanceSearch(filters.query);
  const songsById = new Map(catalog.songs.map((song) => [song.id, song]));
  return getPublishedPerformances(catalog).filter((performance) => {
    const event = catalog.events.find((candidate) => candidate.id === performance.eventId);
    if (!event) return false;
    if (filters.month && !event.date.startsWith(filters.month)) return false;
    if (filters.format && event.format !== filters.format) return false;
    if (filters.role && event.organizerRole !== filters.role) return false;
    if (filters.occasion && !event.occasions.includes(filters.occasion)) return false;
    if (!query) return true;
    const songText = performance.entries
      .map((entry) => {
        const song = entry.songId ? songsById.get(entry.songId) : undefined;
        return [song?.title, song?.reading, ...(song?.aliases ?? []), entry.rawTitle]
          .filter(Boolean)
          .join(' ');
      })
      .join(' ');
    return normalizePerformanceSearch(
      [
        event.title,
        getPerformanceVenue(performance, event),
        event.region,
        performance.label,
        songText
      ]
        .filter(Boolean)
        .join(' ')
    ).includes(query);
  });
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
  const filtered = useMemo(
    () => (catalog ? matchesFilters(catalog, filters) : []),
    [catalog, filters]
  );
  const months = useMemo(() => (catalog ? getMonthOptions(catalog) : []), [catalog]);
  const formatCounts = useMemo(() => {
    if (!catalog) return [];
    const eventById = new Map(catalog.events.map((event) => [event.id, event]));
    const counts = new Map<EventFormat, number>();
    for (const performance of matchesFilters(catalog, { ...filters, format: '' })) {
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
  }, [catalog, filters]);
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

  return (
    <Stack gap="4">
      <Metadata
        title="ライブ・セットリスト"
        description="ピュアリーモンスターの公演とセットリスト。"
        helmet
      />
      <HStack gap="3" justifyContent="space-between" alignItems="center">
        <PerformancePageHeading title="ライブ・セットリスト" />
        <HStack gap="4" flexShrink="0">
          <Text
            role="status"
            aria-live="polite"
            color="fg.muted"
            fontSize="sm"
            fontVariantNumeric="tabular-nums"
          >
            {catalogQuery.isPending
              ? '読み込み中'
              : catalogQuery.isLoadingError
                ? '読み込めません'
                : `${filtered.length}公演`}
          </Text>
          <StatsLink />
        </HStack>
      </HStack>

      <PerformancePanel>
        <Stack as="form" onSubmit={(event) => event.preventDefault()} gap="2">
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

          {formatCounts.length > 0 ? (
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

          {occasions.length > 0 || ROLES.length > 0 ? (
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
      ) : filtered.length === 0 ? (
        <PerformanceState
          title={queryString ? '条件に合う公演はありません' : '公開されたセットリストはありません'}
        >
          {queryString ? (
            <Button variant="outline" onClick={clear}>
              条件をクリア
            </Button>
          ) : null}
        </PerformanceState>
      ) : (
        <PerformanceArchive
          catalog={catalog as PerformanceCatalog}
          performances={filtered}
          queryString={queryString}
          attended={attended}
          attendanceLoading={attendanceLoading}
          onToggleAttended={toggle}
          onOpenPerformance={() =>
            sessionStorage.setItem(ARCHIVE_SCROLL_KEY, String(window.scrollY))
          }
        />
      )}
    </Stack>
  );
}
