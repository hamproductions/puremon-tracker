import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Metadata } from '~/components/layout/Metadata';
import { Text } from '~/components/ui/text';
import {
  EVENT_FORMAT_LABELS,
  ORGANIZER_ROLE_LABELS,
  formatDate,
  getEvent,
  getMonthOptions,
  getPerformanceVenue,
  getPublishedPerformances
} from '~/features/performances/format';
import {
  getPerformanceRecency,
  type CostumeRecency,
  type SongRecency
} from '~/features/performances/recency';
import {
  PerformanceNavigation,
  PerformancePanel,
  PerformanceSelect as SelectFilter,
  PerformancePageHeading,
  PerformanceState,
  PerformanceTag
} from '~/features/performances/components';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import { usePerformanceUrlState } from '~/features/performances/usePerformanceUrlState';
import type { PerformanceSearch } from '~/features/performances/searchState';
import { usePerformanceAnchor } from '~/features/performances/usePerformanceAnchor';
import type {
  CoverStatus,
  EventFormat,
  LengthVariant,
  OrganizerRole,
  PerformanceCatalog,
  PerformanceRecord
} from '~/types/performance';
import { performancePath, songPath } from '~/features/performances/urls';
import { toAppUrl } from '~/utils/url';

interface StatFilters {
  month: string;
  format: string;
  role: string;
}

const FORMATS: EventFormat[] = ['taiban', 'oneman', 'twoman', 'other'];
const ROLES: OrganizerRole[] = ['host', 'cohost', 'guest'];
const VERSION_LABELS: Record<LengthVariant, string> = {
  full: 'フル',
  half: '1ハーフ',
  one_chorus: '1コーラス',
  short: 'ショート',
  other: 'その他',
  unspecified: '指定なし'
};
const VERSION_ORDER: LengthVariant[] = [
  'full',
  'half',
  'one_chorus',
  'short',
  'other',
  'unspecified'
];

function param(search: Record<string, string | string[] | undefined>, key: string) {
  const value = search[key];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function readStatFilters(search: PerformanceSearch): StatFilters {
  return {
    month: param(search, 'month'),
    format: param(search, 'format'),
    role: param(search, 'role')
  };
}

function matchesEvent(event: NonNullable<ReturnType<typeof getEvent>>, filters: StatFilters) {
  return (
    (!filters.month || event.date.startsWith(filters.month)) &&
    (!filters.format || event.format === filters.format) &&
    (!filters.role || event.organizerRole === filters.role)
  );
}

function filteredPerformances(catalog: PerformanceCatalog, filters: StatFilters) {
  return getPublishedPerformances(catalog).filter((performance) => {
    const event = getEvent(catalog, performance.eventId);
    return event ? matchesEvent(event, filters) : false;
  });
}

function sectionEdges(
  performance: PerformanceRecord,
  section: 'main' | 'encore' | 'double_encore'
) {
  const songs = performance.entries
    .filter((entry) => entry.kind === 'song' && entry.section === section && entry.songId)
    .sort((a, b) => a.position - b.position);
  return songs.length > 0
    ? [songs[0].songId as string, songs[songs.length - 1].songId as string]
    : [];
}

function compactDate(value: string) {
  return value.replaceAll('-', '/');
}

function archiveHref(queryString: string, override: Record<string, string>) {
  const params = new URLSearchParams(queryString);
  for (const [key, value] of Object.entries(override)) params.set(key, value);
  return `${toAppUrl('/performances')}?${params.toString()}`;
}

export default function Page() {
  const catalogQuery = usePerformanceCatalog();
  const today = usePerformanceToday();
  const [filters, setFilters, filtersReady] = usePerformanceUrlState(readStatFilters);
  usePerformanceAnchor(Boolean(catalogQuery.data) && filtersReady);
  const [showAllSongs, setShowAllSongs] = useState(false);
  const catalog = catalogQuery.data;
  const performances = useMemo(
    () => (catalog ? filteredPerformances(catalog, filters) : []),
    [catalog, filters]
  );
  const monthOptions = useMemo(() => (catalog ? getMonthOptions(catalog) : []), [catalog]);
  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.month) params.set('month', filters.month);
    if (filters.format) params.set('format', filters.format);
    if (filters.role) params.set('role', filters.role);
    return params.toString();
  }, [filters]);

  useEffect(() => {
    if (!filtersReady) return;
    const params = new URLSearchParams(window.location.search);
    for (const key of ['month', 'format', 'role']) params.delete(key);
    const next = new URLSearchParams(queryString);
    next.forEach((value, key) => params.set(key, value));
    const suffix = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${suffix ? `?${suffix}` : ''}${window.location.hash}`
    );
  }, [queryString, filtersReady]);

  const metricData = useMemo(() => {
    if (!catalog) return null;
    const songCounts = new Map<
      string,
      {
        occurrences: number;
        performances: Set<string>;
        completePerformances: Set<string>;
        versions: Map<LengthVariant, number>;
        firstDate: string;
        lastDate: string;
      }
    >();
    const openerCounts = new Map<string, number>();
    const closerCounts = new Map<string, number>();
    const encoreOpenerCounts = new Map<string, number>();
    const encoreCloserCounts = new Map<string, number>();
    const doubleEncoreOpenerCounts = new Map<string, number>();
    const doubleEncoreCloserCounts = new Map<string, number>();
    const unitCounts = new Map<string, number>();
    const coverCounts = new Map<string, number>();
    const monthlyCounts = new Map<string, { events: Set<string>; slots: number }>();
    const venueCounts = new Map<string, { events: Set<string>; slots: number }>();
    const completenessCounts = { complete: 0, partial: 0, unknown: 0 };

    for (const performance of performances) {
      const event = getEvent(catalog, performance.eventId);
      completenessCounts[performance.completeness] += 1;
      if (event) {
        const month = event.date.slice(0, 7);
        const monthCount = monthlyCounts.get(month) ?? { events: new Set<string>(), slots: 0 };
        monthCount.events.add(event.id);
        monthCount.slots += 1;
        monthlyCounts.set(month, monthCount);
        const venueName = getPerformanceVenue(performance, event);
        const venue = venueCounts.get(venueName) ?? { events: new Set<string>(), slots: 0 };
        venue.events.add(event.id);
        venue.slots += 1;
        venueCounts.set(venueName, venue);
      }
      for (const entry of performance.entries) {
        if (entry.kind !== 'song' || !entry.songId) continue;
        const data = songCounts.get(entry.songId) ?? {
          occurrences: 0,
          performances: new Set<string>(),
          completePerformances: new Set<string>(),
          versions: new Map<LengthVariant, number>(),
          firstDate: event?.date ?? '',
          lastDate: event?.date ?? ''
        };
        data.occurrences += 1;
        data.performances.add(performance.id);
        if (performance.completeness === 'complete') {
          data.completePerformances.add(performance.id);
        }
        if (event?.date) {
          data.firstDate = data.firstDate
            ? event.date < data.firstDate
              ? event.date
              : data.firstDate
            : event.date;
          data.lastDate = data.lastDate
            ? event.date > data.lastDate
              ? event.date
              : data.lastDate
            : event.date;
        }
        data.versions.set(entry.lengthVariant, (data.versions.get(entry.lengthVariant) ?? 0) + 1);
        songCounts.set(entry.songId, data);
        if (entry.coverStatus === 'cover')
          coverCounts.set(entry.songId, (coverCounts.get(entry.songId) ?? 0) + 1);
        for (const artistId of entry.artistIds) {
          const artist = catalog.artists.find((candidate) => candidate.id === artistId);
          if (artist?.kind === 'unit')
            unitCounts.set(artistId, (unitCounts.get(artistId) ?? 0) + 1);
        }
      }
      if (performance.completeness === 'complete') {
        const sections = [
          { section: 'main' as const, opener: openerCounts, closer: closerCounts },
          { section: 'encore' as const, opener: encoreOpenerCounts, closer: encoreCloserCounts },
          {
            section: 'double_encore' as const,
            opener: doubleEncoreOpenerCounts,
            closer: doubleEncoreCloserCounts
          }
        ];
        for (const item of sections) {
          const edges = sectionEdges(performance, item.section);
          if (edges.length === 0) continue;
          item.opener.set(edges[0], (item.opener.get(edges[0]) ?? 0) + 1);
          item.closer.set(edges[1], (item.closer.get(edges[1]) ?? 0) + 1);
        }
      }
    }

    const songs = [...songCounts.entries()]
      .map(([songId, data]) => ({
        song: catalog.songs.find((song) => song.id === songId),
        songId,
        ...data
      }))
      .filter((item): item is typeof item & { song: NonNullable<typeof item.song> } =>
        Boolean(item.song)
      )
      .sort((a, b) => b.occurrences - a.occurrences || a.song.title.localeCompare(b.song.title));
    const eventCounts = new Map<string, { events: Set<string>; slots: Set<string> }>();
    for (const performance of performances) {
      const event = getEvent(catalog, performance.eventId);
      if (!event || event.format === 'unknown' || event.organizerRole === 'unknown') continue;
      const key = `${event.format}|${event.organizerRole}`;
      const value = eventCounts.get(key) ?? { events: new Set<string>(), slots: new Set<string>() };
      value.events.add(event.id);
      value.slots.add(performance.id);
      eventCounts.set(key, value);
    }
    const eventPatterns = [...eventCounts.entries()]
      .map(([key, value]) => {
        const [format, role] = key.split('|') as [EventFormat, OrganizerRole];
        return { format, role, events: value.events.size, slots: value.slots.size };
      })
      .sort((a, b) => b.events - a.events || b.slots - a.slots);

    const recency = getPerformanceRecency(catalog, performances, today);
    const recordedPerformances = performances.filter((performance) => {
      const event = getEvent(catalog, performance.eventId);
      return Boolean(event && event.date <= today);
    });
    const latestBySong = new Map<
      string,
      { date: string; performanceId: string; position: number; performanceIndex: number }
    >();
    const latestCoverageDate = today;
    for (const [performanceIndex, performance] of recordedPerformances.entries()) {
      const event = getEvent(catalog, performance.eventId);
      if (!event) continue;
      const entries = performance.entries
        .filter((entry) => entry.kind === 'song' && entry.songId)
        .sort((a, b) => b.position - a.position);
      for (const entry of entries) {
        if (!entry.songId || latestBySong.has(entry.songId)) continue;
        latestBySong.set(entry.songId, {
          date: event.date,
          performanceId: performance.id,
          position: entry.position,
          performanceIndex
        });
      }
    }
    const latestSongs = [...latestBySong.entries()]
      .map(([songId, latest]) => ({
        song: catalog.songs.find((song) => song.id === songId),
        songId,
        latest: {
          ...latest,
          gapDays: Math.max(
            0,
            Math.floor(
              (Date.parse(`${latestCoverageDate}T00:00:00Z`) -
                Date.parse(`${latest.date}T00:00:00Z`)) /
                86_400_000
            )
          ),
          completeSlotsSince: recordedPerformances
            .slice(0, latest.performanceIndex)
            .filter((performance) => performance.completeness === 'complete').length
        }
      }))
      .filter((item): item is typeof item & { song: NonNullable<typeof item.song> } =>
        Boolean(item.song)
      )
      .sort(
        (a, b) =>
          a.latest.performanceIndex - b.latest.performanceIndex ||
          b.latest.position - a.latest.position
      );
    return {
      songs,
      openerCounts,
      closerCounts,
      encoreOpenerCounts,
      encoreCloserCounts,
      doubleEncoreOpenerCounts,
      doubleEncoreCloserCounts,
      unitCounts,
      coverCounts,
      eventPatterns,
      recency,
      latestSongs,
      monthlyCounts,
      venueCounts,
      completenessCounts,
      completePerformanceCount: performances.filter(
        (performance) => performance.completeness === 'complete'
      ).length
    };
  }, [catalog, performances, today]);

  const update = (key: keyof StatFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value }));
  const clear = () => setFilters({ month: '', format: '', role: '' });

  if (catalogQuery.isPending) {
    return (
      <Stack gap="5" pt="2">
        <PerformanceNavigation active="stats" />
        <PerformanceState
          title="統計を読み込んでいます"
          description="公開データを集計しています。"
        />
      </Stack>
    );
  }

  if (catalogQuery.isError) {
    return (
      <Stack gap="5" pt="2">
        <PerformanceNavigation active="stats" />
        <PerformanceState
          title="統計を読み込めませんでした"
          description="時間をおいて、もう一度お試しください。"
        >
          <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
            再読み込み
          </Button>
        </PerformanceState>
      </Stack>
    );
  }

  const publicCatalog = catalog as PerformanceCatalog;
  const data = metricData;
  const songById = new Map(publicCatalog.songs.map((song) => [song.id, song]));
  const artistById = new Map(publicCatalog.artists.map((artist) => [artist.id, artist]));
  const latestSongById = new Map((data?.latestSongs ?? []).map((item) => [item.songId, item]));
  const completePerformanceCount = data?.completePerformanceCount ?? 0;
  const hasUnitRecords = (data?.unitCounts.size ?? 0) > 0;
  const monthPatterns = [...(data?.monthlyCounts.entries() ?? [])].sort(([a], [b]) =>
    b.localeCompare(a)
  );
  const venuePatterns = [...(data?.venueCounts.entries() ?? [])].sort(
    ([, a], [, b]) => b.slots - a.slots
  );
  return (
    <Stack gap="3" pt="1">
      <Metadata title="統計" description="セットリストから集計した楽曲・公演統計。" helmet />
      <PerformanceNavigation active="stats" />
      <PerformancePageHeading title="公演統計" />
      <PerformancePanel>
        <Stack gap="3">
          <Grid
            gap="2.5"
            alignItems="end"
            gridTemplateColumns={{
              base: 'repeat(2, minmax(0, 1fr))',
              sm: 'repeat(3, minmax(0, 1fr))'
            }}
          >
            <SelectFilter
              label="月"
              value={filters.month}
              onChange={(value) => update('month', value)}
            >
              <option value="">すべて</option>
              {monthOptions.map((month) => (
                <option key={month} value={month}>
                  {month}
                </option>
              ))}
            </SelectFilter>
            <SelectFilter
              label="公演形式"
              value={filters.format}
              onChange={(value) => update('format', value)}
            >
              <option value="">すべて</option>
              {FORMATS.map((format) => (
                <option key={format} value={format}>
                  {EVENT_FORMAT_LABELS[format]}
                </option>
              ))}
            </SelectFilter>
            <SelectFilter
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
            </SelectFilter>
            {queryString ? (
              <Button type="button" variant="ghost" size="sm" onClick={clear}>
                条件をクリア
              </Button>
            ) : null}
          </Grid>
          <HStack gap="2" flexWrap="wrap">
            {filters.month ? <PerformanceTag>{filters.month}</PerformanceTag> : null}
            {filters.format ? (
              <PerformanceTag>{EVENT_FORMAT_LABELS[filters.format as EventFormat]}</PerformanceTag>
            ) : null}
            {filters.role ? (
              <PerformanceTag>
                {ORGANIZER_ROLE_LABELS[filters.role as OrganizerRole]}
              </PerformanceTag>
            ) : null}
            <Text role="status" color="fg.muted" fontSize="xs">
              {performances.length} 公演
            </Text>
          </HStack>
          <HStack as="nav" aria-label="統計内の項目" gap="3" overflowX="auto">
            {[
              ['songs-ranked', '演奏回数'],
              ['songs-sections', '曲順の傾向'],
              ['songs-recent', '曲の記録間隔'],
              ['costumes-recent', '衣装の記録間隔'],
              ['event-patterns', '公演形式'],
              ['month-venue-patterns', '月・会場']
            ].map(([id, label]) => (
              <Link
                key={id}
                href={`#${id}`}
                onClick={() => {
                  const section = document.getElementById(id);
                  if (section instanceof HTMLDetailsElement) section.open = true;
                }}
                display="inline-flex"
                flexShrink="0"
                alignItems="center"
                minH="11"
                color="accent.text"
                fontSize="xs"
              >
                {label}
              </Link>
            ))}
          </HStack>
        </Stack>
      </PerformancePanel>

      {performances.length === 0 ? (
        <PerformanceState
          title="この条件の公開データはありません"
          description="条件を変更するか、公開済みセットリストの追加をお待ちください。"
        />
      ) : (
        <Stack gap="3">
          <PerformancePanel>
            <Grid gap="3" columns={2}>
              <StatCard label="公演数" value={performances.length} note="条件に合う公演の数。" />
              <StatCard
                label="楽曲数"
                value={data?.songs.length ?? 0}
                note="セットリストに登場する曲数。"
              />
            </Grid>
          </PerformancePanel>

          <RecencyPanels
            songs={data?.recency.songs ?? []}
            costumes={data?.recency.costumes ?? []}
            filtered={Boolean(queryString)}
            queryString={queryString}
          />

          <Stack id="songs-ranked" gap="3" scrollMarginTop="20">
            <PerformancePageHeading
              title="よく演奏される楽曲"
              description="選択範囲の記録です。未収録期間は含みません。演奏率の分母は完全セットリストです。"
              level="section"
            />
            {data?.songs.length ? (
              <PerformancePanel>
                <Stack gap="0">
                  {data.songs.slice(0, showAllSongs ? undefined : 8).map((item) => {
                    const rank =
                      data.songs.findIndex(
                        (candidate) => candidate.occurrences === item.occurrences
                      ) + 1;
                    const lastRecord = latestSongById.get(item.songId);
                    const completeAppearances = item.completePerformances.size;
                    const playRate = completePerformanceCount
                      ? Math.round((completeAppearances / completePerformanceCount) * 100)
                      : null;
                    return (
                      <Box
                        key={item.songId}
                        display="grid"
                        gap="2"
                        alignItems="center"
                        gridTemplateColumns={{
                          base: '2rem minmax(0, 1fr)',
                          sm: '2.5rem minmax(0, 1fr)'
                        }}
                        borderColor="board.border"
                        borderTopWidth="1px"
                        py="2"
                        _first={{ borderTopWidth: '0' }}
                      >
                        <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
                          {rank}位
                        </Text>
                        <Stack
                          display={{ base: 'flex', lg: 'grid' }}
                          gap={{ base: '1', lg: '4' }}
                          alignItems={{ lg: 'center' }}
                          gridTemplateColumns={{ lg: 'minmax(0, 1fr) auto 160px' }}
                          minW="0"
                        >
                          <Link
                            href={`${toAppUrl(songPath(item.song))}${queryString ? `?${queryString}` : ''}`}
                            color="accent.text"
                            textDecoration="underline"
                            fontWeight="semibold"
                            textUnderlineOffset="3px"
                          >
                            {item.song.title}
                          </Link>
                          <HStack gap="2" flexWrap="wrap">
                            <PerformanceTag>{item.occurrences} 回</PerformanceTag>
                            {item.performances.size !== item.occurrences ? (
                              <Text color="fg.muted" fontSize="xs">
                                {item.performances.size}公演
                              </Text>
                            ) : null}
                            <Text color="fg.muted" fontSize="xs">
                              演奏率 {playRate === null ? '—' : `${playRate}%`}（
                              {completeAppearances}/{completePerformanceCount} 完全公演）
                            </Text>
                          </HStack>
                          <styled.details>
                            <styled.summary
                              cursor="pointer"
                              display="inline-flex"
                              alignItems="center"
                              minH="8"
                              color="accent.text"
                              fontSize="xs"
                            >
                              記録・曲尺の内訳
                            </styled.summary>
                            <Text color="fg.muted" fontSize="xs">
                              初回 {compactDate(item.firstDate)} · 最終 {compactDate(item.lastDate)}
                            </Text>
                            {lastRecord ? (
                              <Text color="fg.muted" fontSize="xs">
                                最終演奏から{lastRecord.latest.gapDays}日
                              </Text>
                            ) : null}
                            <HStack gap="1.5" pb="1" flexWrap="wrap">
                              {[...item.versions.entries()]
                                .filter(([version]) => version !== 'unspecified')
                                .sort(
                                  ([a], [b]) => VERSION_ORDER.indexOf(a) - VERSION_ORDER.indexOf(b)
                                )
                                .map(([version, count]) => (
                                  <PerformanceTag
                                    key={version}
                                    kind={
                                      version === 'full'
                                        ? 'full'
                                        : version === 'half'
                                          ? 'half'
                                          : 'neutral'
                                    }
                                  >
                                    {VERSION_LABELS[version]} {count}
                                  </PerformanceTag>
                                ))}
                            </HStack>
                          </styled.details>
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
                {data.songs.length > 8 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllSongs((value) => !value)}
                    mt="2"
                  >
                    {showAllSongs
                      ? '上位8曲に戻す'
                      : `すべての楽曲を見る（${data.songs.length}曲）`}
                  </Button>
                ) : null}
              </PerformancePanel>
            ) : (
              <PerformanceState
                title="楽曲データがありません"
                description="公開済みセットリストの曲項目が集計対象です。"
              />
            )}
          </Stack>

          <PerformancePanel>
            <Grid id="songs-sections" gap="4" scrollMarginTop="20" columns={{ base: 1, lg: 2 }}>
              <RankedSongs
                title="本編のオープナー"
                catalog={publicCatalog}
                counts={data?.openerCounts ?? new Map()}
                queryString={queryString}
              />
              <RankedSongs
                title="本編のクローザー"
                catalog={publicCatalog}
                counts={data?.closerCounts ?? new Map()}
                queryString={queryString}
              />
              <RankedSongs
                title="アンコールの最初"
                catalog={publicCatalog}
                counts={data?.encoreOpenerCounts ?? new Map()}
                queryString={queryString}
              />
              <RankedSongs
                title="アンコールの最後"
                catalog={publicCatalog}
                counts={data?.encoreCloserCounts ?? new Map()}
                queryString={queryString}
              />
              <RankedSongs
                title="ダブルアンコールの最初"
                catalog={publicCatalog}
                counts={data?.doubleEncoreOpenerCounts ?? new Map()}
                queryString={queryString}
              />
              <RankedSongs
                title="ダブルアンコールの最後"
                catalog={publicCatalog}
                counts={data?.doubleEncoreCloserCounts ?? new Map()}
                queryString={queryString}
              />
            </Grid>
            <Text mt="3" color="fg.muted" fontSize="xs">
              曲順が確定した公演の楽曲から、MC・SEを除いて集計しています。アンコールは本編と分けています。
            </Text>
          </PerformancePanel>

          <Grid gap="4" columns={{ base: 1, lg: hasUnitRecords ? 2 : 1 }}>
            {hasUnitRecords ? (
              <PerformancePanel>
                <Stack gap="2">
                  <Stack gap="1">
                    <Text fontWeight="bold">ユニット演奏</Text>
                    <Text color="fg.muted" fontSize="xs">
                      公演で演奏されたユニット曲の回数。
                    </Text>
                  </Stack>
                  {[...(data?.unitCounts.entries() ?? [])]
                    .map(([id, count]) => ({ artist: artistById.get(id), count }))
                    .filter(
                      (item): item is { artist: NonNullable<typeof item.artist>; count: number } =>
                        Boolean(item.artist)
                    )
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 12)
                    .map(({ artist, count }, index) => (
                      <HStack
                        key={artist.id}
                        justifyContent="space-between"
                        borderColor="board.border"
                        borderTopWidth={index === 0 ? '0' : '1px'}
                        pt="2"
                      >
                        <Text fontSize="sm">{artist.name}</Text>
                        <PerformanceTag kind="unit">{count} 曲項目</PerformanceTag>
                      </HStack>
                    ))}
                </Stack>
              </PerformancePanel>
            ) : null}
            <PerformancePanel>
              <styled.details>
                <styled.summary cursor="pointer" minH="11" fontWeight="semibold">
                  カバー履歴
                </styled.summary>
                <Stack gap="3" pt="2">
                  <Stack gap="1">
                    <Text fontWeight="bold">カバー履歴</Text>
                    <Text color="fg.muted" fontSize="xs">
                      カバーとして演奏された回数。
                    </Text>
                  </Stack>
                  {[...(data?.coverCounts.entries() ?? [])]
                    .map(([id, count]) => ({ song: songById.get(id), count }))
                    .filter(
                      (item): item is { song: NonNullable<typeof item.song>; count: number } =>
                        Boolean(item.song)
                    )
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 12)
                    .map(({ song, count }, index) => (
                      <HStack
                        key={song.id}
                        gap="2"
                        justifyContent="space-between"
                        borderColor="board.border"
                        borderTopWidth={index === 0 ? '0' : '1px'}
                        pt="2"
                      >
                        <Stack gap="0.5">
                          <Link
                            href={`${toAppUrl(songPath(song))}${queryString ? `?${queryString}` : ''}`}
                            color="accent.text"
                            textDecoration="underline"
                            fontSize="sm"
                            textUnderlineOffset="3px"
                          >
                            {song.title}
                          </Link>
                          {song.originalArtist ? (
                            <Text color="fg.muted" fontSize="xs">
                              原曲: {song.originalArtist}
                            </Text>
                          ) : null}
                        </Stack>
                        <PerformanceTag kind="cover">{count} 回</PerformanceTag>
                      </HStack>
                    ))}
                  {(data?.coverCounts.size ?? 0) === 0 ? (
                    <Text color="fg.muted" fontSize="sm">
                      公開記録なし
                    </Text>
                  ) : null}
                </Stack>
              </styled.details>
            </PerformancePanel>
          </Grid>

          <PerformancePanel>
            <Stack id="event-patterns" gap="3" scrollMarginTop="20">
              <PerformancePageHeading
                title="公演形式・主催区分"
                description="イベント数と公演枠数は別々に数えています。"
                level="section"
              />
              <Stack gap="0">
                {data?.eventPatterns
                  .filter((pattern) => pattern.format !== 'unknown' || pattern.role !== 'unknown')
                  .map((pattern, index) => (
                    <HStack
                      key={`${pattern.format}-${pattern.role}`}
                      gap="3"
                      justifyContent="space-between"
                      borderColor="board.border"
                      borderTopWidth={index === 0 ? '0' : '1px'}
                      py="2"
                    >
                      <HStack gap="2" flexWrap="wrap">
                        {pattern.format !== 'unknown' ? (
                          <PerformanceTag>{EVENT_FORMAT_LABELS[pattern.format]}</PerformanceTag>
                        ) : null}
                        {pattern.role !== 'unknown' ? (
                          <PerformanceTag>{ORGANIZER_ROLE_LABELS[pattern.role]}</PerformanceTag>
                        ) : null}
                      </HStack>
                      <Text flexShrink="0" color="fg.muted" fontSize="xs">
                        {pattern.events !== pattern.slots ? `${pattern.events} イベント · ` : ''}
                        {pattern.slots} 公演
                      </Text>
                    </HStack>
                  ))}
                {!data?.eventPatterns.some(
                  (pattern) => pattern.format !== 'unknown' || pattern.role !== 'unknown'
                ) ? (
                  <Text color="fg.muted" fontSize="sm">
                    公開記録なし
                  </Text>
                ) : null}
              </Stack>
            </Stack>
          </PerformancePanel>

          <PerformancePanel>
            <Stack id="month-venue-patterns" gap="3" scrollMarginTop="20">
              <PerformancePageHeading title="月別・会場別" level="section" />
              <Grid gap="5" pt="2" columns={{ base: 1, md: 2 }}>
                <Stack gap="2">
                  <Text fontSize="sm" fontWeight="semibold">
                    月別
                  </Text>
                  {monthPatterns.map(([month, pattern], index) => (
                    <HStack
                      key={month}
                      gap="3"
                      justifyContent="space-between"
                      borderColor="board.border"
                      borderTopWidth={index === 0 ? '0' : '1px'}
                      pt="2"
                    >
                      <Link
                        href={archiveHref(queryString, { month })}
                        color="accent.text"
                        textDecoration="underline"
                        fontSize="sm"
                        fontWeight="semibold"
                        textUnderlineOffset="3px"
                      >
                        {month}
                      </Link>
                      <Text color="fg.default" fontSize="sm" whiteSpace="nowrap">
                        {pattern.events.size !== pattern.slots ? (
                          <>
                            <strong>{pattern.events.size}</strong>イベント ·{' '}
                          </>
                        ) : null}
                        <strong>{pattern.slots}</strong>公演
                      </Text>
                    </HStack>
                  ))}
                </Stack>
                <Stack gap="2">
                  <Text fontSize="sm" fontWeight="semibold">
                    会場別
                  </Text>
                  {venuePatterns.slice(0, 12).map(([venue, pattern], index) => (
                    <HStack
                      key={venue}
                      gap="3"
                      justifyContent="space-between"
                      borderColor="board.border"
                      borderTopWidth={index === 0 ? '0' : '1px'}
                      pt="2"
                    >
                      <Link
                        href={archiveHref(queryString, { q: venue })}
                        color="accent.text"
                        textDecoration="underline"
                        fontSize="sm"
                        fontWeight="semibold"
                        textUnderlineOffset="3px"
                      >
                        {venue}
                      </Link>
                      <Text flexShrink="0" color="fg.default" fontSize="sm" whiteSpace="nowrap">
                        {pattern.events.size !== pattern.slots ? (
                          <>
                            <strong>{pattern.events.size}</strong>イベント ·{' '}
                          </>
                        ) : null}
                        <strong>{pattern.slots}</strong>公演
                      </Text>
                    </HStack>
                  ))}
                </Stack>
              </Grid>
            </Stack>
          </PerformancePanel>
        </Stack>
      )}

      <Stack gap="2" borderColor="board.border" borderTopWidth="1px" pt="4">
        <Text fontSize="sm" fontWeight="semibold">
          集計方法
        </Text>
        <Text color="fg.muted" fontSize="xs">
          演奏回数は曲目ごとに数え、同じ公演内の再演も含みます。公演数は同じ公演内の再演を1公演として数えます。ランキングは同数を同順位として表示します。
        </Text>
        <styled.details>
          <styled.summary cursor="pointer" minH="11" fontSize="sm">
            収録範囲
          </styled.summary>
          <Text color="fg.muted" fontSize="xs">
            選択した{performances.length}公演の記録から集計しています。全曲収録は
            {metricData?.completenessCounts.complete ?? 0}公演です。記録のない公演は含まれません。
          </Text>
        </styled.details>
      </Stack>
    </Stack>
  );
}

function RecencyPanels({
  songs,
  costumes,
  filtered,
  queryString
}: {
  songs: SongRecency[];
  costumes: CostumeRecency[];
  filtered: boolean;
  queryString: string;
}) {
  const [showAllSongs, setShowAllSongs] = useState(false);
  const [showAllCostumes, setShowAllCostumes] = useState(false);
  const [costumeScope, setCostumeScope] = useState<'song' | 'all'>('song');
  const costumesInScope = costumes.filter((item) => costumeScope === 'all' || item.isSongCostume);
  const [songScope, setSongScope] = useState<CoverStatus>('original');
  const songScopes: { value: CoverStatus; label: string }[] = [
    { value: 'original', label: 'オリジナル' },
    { value: 'cover', label: 'カバー' },
    ...(songScope === 'unknown' || songs.some((song) => song.coverStatus === 'unknown')
      ? [{ value: 'unknown' as const, label: 'その他' }]
      : [])
  ];
  const songsInScope = songs.filter((song) => song.coverStatus === songScope);

  return (
    <PerformancePanel>
      <Stack gap="4">
        {filtered ? (
          <Text color="fg.muted" fontSize="xs">
            選択条件内の最終記録
          </Text>
        ) : null}
        <Stack id="songs-recent" gap="3" scrollMarginTop="20">
          <PerformancePageHeading
            title="しばらく演奏されていない曲"
            description="日数の多い順。最終公演と記録公演数を表示します。"
            level="section"
          />
          <HStack aria-label="楽曲の区分" gap="2" flexWrap="wrap">
            {songScopes.map((option) => {
              const count = songs.filter((song) => song.coverStatus === option.value).length;
              return (
                <Button
                  key={option.value}
                  type="button"
                  variant={songScope === option.value ? 'outline' : 'ghost'}
                  size="sm"
                  aria-pressed={songScope === option.value}
                  onClick={() => setSongScope(option.value)}
                >
                  {option.label} · {count}
                </Button>
              );
            })}
          </HStack>
          {songsInScope.length > 0 ? (
            <Stack as="ol" role="list" gap="0" m="0" p="0" listStyle="none">
              {songsInScope.slice(0, showAllSongs ? undefined : 12).map((item) => (
                <RecencyRow
                  key={`${item.song.id}-${item.coverStatus}`}
                  title={item.song.title}
                  performanceCount={item.performanceCount}
                  latest={item.latest}
                  queryString={queryString}
                  song={item.song}
                />
              ))}
            </Stack>
          ) : (
            <Text color="fg.muted" fontSize="sm">
              この区分の記録はありません。
            </Text>
          )}
          {songsInScope.length > 12 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAllSongs((value) => !value)}
              alignSelf="start"
            >
              {showAllSongs ? '上位12曲に戻す' : `すべての曲を見る（${songsInScope.length}曲）`}
            </Button>
          ) : null}
        </Stack>

        <Stack
          id="costumes-recent"
          gap="3"
          borderColor="board.border"
          borderTopWidth="1px"
          pt="4"
          scrollMarginTop="20"
        >
          <PerformancePageHeading
            title="衣装の最終確認"
            description="最後に確認できた公演が古い順。確認からの日数と記録公演数を表示します。"
            level="section"
          />
          <Text color="fg.muted" fontSize="xs">
            衣装が分かる公演のみ集計。楽曲衣装を優先して表示します。
          </Text>
          <HStack aria-label="衣装の区分" gap="2" flexWrap="wrap">
            {(
              [
                { value: 'song', label: '楽曲衣装' },
                { value: 'all', label: 'すべて' }
              ] as const
            ).map((option) => (
              <Button
                key={option.value}
                type="button"
                variant={costumeScope === option.value ? 'outline' : 'ghost'}
                size="sm"
                aria-pressed={costumeScope === option.value}
                onClick={() => {
                  setCostumeScope(option.value);
                  setShowAllCostumes(false);
                }}
              >
                {option.label}
              </Button>
            ))}
          </HStack>
          {costumesInScope.length > 0 ? (
            <Stack as="ol" role="list" gap="0" m="0" p="0" listStyle="none">
              {costumesInScope.slice(0, showAllCostumes ? undefined : 12).map((item) => {
                const memberNames = item.memberNames.filter(
                  (name) => !item.costume.name.includes(name)
                );
                return (
                  <RecencyRow
                    key={item.costume.id}
                    title={item.costume.name}
                    status={memberNames.length ? memberNames.join('、') : undefined}
                    performanceCount={item.performanceCount}
                    latest={item.latest}
                    queryString={queryString}
                    daysLabel="確認から"
                  />
                );
              })}
            </Stack>
          ) : (
            <Text color="fg.muted" fontSize="sm">
              衣装の記録はありません。
            </Text>
          )}
          {costumesInScope.length > 12 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAllCostumes((value) => !value)}
              alignSelf="start"
            >
              {showAllCostumes
                ? '上位12着に戻す'
                : `すべての衣装を見る（${costumesInScope.length}着）`}
            </Button>
          ) : null}
        </Stack>
      </Stack>
    </PerformancePanel>
  );
}

function RecencyRow({
  title,
  status,
  performanceCount,
  latest,
  queryString,
  song,
  daysLabel
}: {
  title: string;
  status?: string;
  performanceCount: number;
  latest: SongRecency['latest'];
  queryString: string;
  song?: SongRecency['song'];
  daysLabel?: string;
}) {
  const lastPerformanceHref = `${toAppUrl(performancePath(latest.performance, latest.event))}${queryString ? `?${queryString}` : ''}`;
  const songHref = song
    ? `${toAppUrl(songPath(song))}${queryString ? `?${queryString}` : ''}`
    : undefined;

  return (
    <Box
      as="li"
      borderColor="board.border"
      borderTopWidth="1px"
      py="3"
      _first={{ borderTopWidth: '0' }}
    >
      <Stack gap="1.5">
        <Grid gap="2" alignItems="start" gridTemplateColumns="minmax(0, 1fr) auto">
          <Stack gap="1" minW="0">
            {songHref ? (
              <Link
                href={songHref}
                color="accent.text"
                textDecoration="underline"
                fontSize="sm"
                fontWeight="semibold"
                textUnderlineOffset="3px"
                overflowWrap="anywhere"
              >
                {title}
              </Link>
            ) : (
              <Text fontSize="sm" fontWeight="semibold" overflowWrap="anywhere">
                {title}
              </Text>
            )}
            {status ? (
              <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
                {status}
              </Text>
            ) : null}
          </Stack>
          <Text
            color="fg.default"
            fontSize="lg"
            fontWeight="bold"
            fontVariantNumeric="tabular-nums"
            whiteSpace="nowrap"
          >
            {daysLabel ? `${daysLabel} ` : ''}
            {latest.daysSince}日
          </Text>
        </Grid>
        <HStack gap="2" color="fg.muted" fontSize="xs" flexWrap="wrap">
          <time dateTime={latest.date}>{formatDate(latest.date)}</time>
          <Text>{performanceCount}公演</Text>
        </HStack>
        <Link
          href={lastPerformanceHref}
          display="block"
          color="accent.text"
          textDecoration="underline"
          fontSize="xs"
          textUnderlineOffset="3px"
          overflowWrap="anywhere"
        >
          最終公演: {latest.event.title}
          {latest.performance.label ? ` · ${latest.performance.label}` : ''}
        </Link>
      </Stack>
    </Box>
  );
}

function StatCard({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <Stack gap="1" py="3">
      <Text title={note} color="fg.muted" fontSize="xs">
        {label}
      </Text>
      <Text fontSize="xl" fontWeight="bold">
        {value}
      </Text>
    </Stack>
  );
}

function RankedSongs({
  title,
  catalog,
  counts,
  queryString
}: {
  title: string;
  catalog: PerformanceCatalog;
  counts: Map<string, number>;
  queryString: string;
}) {
  const ranked = [...counts.entries()]
    .map(([songId, count]) => ({
      song: catalog.songs.find((candidate) => candidate.id === songId),
      songId,
      count
    }))
    .filter((item): item is typeof item & { song: NonNullable<typeof item.song> } =>
      Boolean(item.song)
    )
    .sort((a, b) => b.count - a.count || a.song.title.localeCompare(b.song.title));
  if (ranked.length === 0) return null;
  return (
    <Stack gap="2.5">
      <Text fontWeight="bold">{title}</Text>
      {ranked.length > 0 ? (
        ranked.slice(0, 6).map((item, index) => {
          const rank = ranked.findIndex((candidate) => candidate.count === item.count) + 1;
          return (
            <HStack
              key={item.songId}
              gap="2"
              justifyContent="space-between"
              borderColor="board.border"
              borderTopWidth={index === 0 ? '0' : '1px'}
              pt="2"
            >
              <HStack gap="2" minW="0">
                <Text color="fg.muted" fontSize="xs">
                  {rank}位
                </Text>
                <Link
                  href={`${toAppUrl(songPath(item.song))}${queryString ? `?${queryString}` : ''}`}
                  color="accent.text"
                  textDecoration="underline"
                  fontSize="sm"
                  textUnderlineOffset="3px"
                >
                  {item.song.title}
                </Link>
              </HStack>
              <PerformanceTag>{item.count} 回</PerformanceTag>
            </HStack>
          );
        })
      ) : (
        <Text color="fg.muted" fontSize="sm">
          ランキング対象の曲目はありません
        </Text>
      )}
    </Stack>
  );
}
