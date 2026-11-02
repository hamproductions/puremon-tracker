import { FaArrowLeft } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Metadata } from '~/components/layout/Metadata';
import { Text } from '~/components/ui/text';
import {
  CostumeCredits,
  MemberCredits,
  AbsenceCredits,
  PerformanceNavigation,
  PerformancePageHeading,
  PerformancePanel,
  PerformanceState,
  PerformanceTag
} from '~/features/performances/components';
import {
  EVENT_FORMAT_LABELS,
  ORGANIZER_ROLE_LABELS,
  COVER_LABELS,
  formatDate,
  getEntryArtists,
  getOccasionLabel,
  getPerformanceVenue,
  getPublishedPerformances
} from '~/features/performances/format';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import { usePerformanceAnchor } from '~/features/performances/usePerformanceAnchor';
import { usePerformanceSearch } from '~/features/performances/usePerformanceUrlState';
import { getSongCostumes, resolveCostumes } from '~/features/performances/costumes';
import { ENTRY_TAG_LABELS } from '~/features/performances/entryTags';
import type {
  LengthVariant,
  PerformanceCatalog,
  PerformanceEvent,
  SetlistEntry
} from '~/types/performance';
import { performancePath, performanceRouteId } from '~/features/performances/urls';
import { toAppUrl } from '~/utils/url';

function searchSuffix(
  search: Record<string, string | string[] | undefined>,
  keys = Object.keys(search)
) {
  const params = new URLSearchParams();
  for (const key of keys) {
    const value = search[key];
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

interface Appearance {
  performanceId: string;
  performanceLabel: string;
  performanceIndex: number;
  entry: SetlistEntry;
  participation: PerformanceCatalog['performances'][number]['participation'];
  costumes: PerformanceCatalog['performances'][number]['costumes'];
  eventTitle: string;
  date: string;
  venue: string;
  eventStatus: PerformanceEvent['status'];
}

interface StatFilters {
  month: string;
  format: string;
  role: string;
  occasion: string;
}

const VERSION_LABELS: Record<LengthVariant, string> = {
  full: 'フル',
  half: '1ハーフ',
  one_chorus: '1コーラス',
  short: 'ショート',
  other: 'その他',
  unspecified: '指定なし'
};

function calendarDayOrdinal(value: string): number | undefined {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return Math.floor(timestamp / 86_400_000);
}

function getAppearances(
  catalog: PerformanceCatalog,
  songId: string,
  filters: StatFilters
): Appearance[] {
  const events = new Map(catalog.events.map((event) => [event.id, event]));
  return getPublishedPerformances(catalog)
    .flatMap((performance, performanceIndex) => {
      const event = events.get(performance.eventId);
      if (
        !event ||
        (filters.month && !event.date.startsWith(filters.month)) ||
        (filters.format && event.format !== filters.format) ||
        (filters.role && event.organizerRole !== filters.role) ||
        (filters.occasion && !event.occasions.includes(filters.occasion))
      ) {
        return [];
      }
      return performance.entries
        .filter((entry) => entry.songId === songId && entry.kind === 'song')
        .map((entry) => ({
          performanceId: performance.id,
          performanceLabel: performance.label,
          performanceIndex,
          entry,
          participation: performance.participation,
          costumes: getSongCostumes(entry, performance),
          eventTitle: event.title,
          date: event.date,
          venue: getPerformanceVenue(performance, event),
          eventStatus: event.status
        }));
    })
    .sort((a, b) => a.performanceIndex - b.performanceIndex || b.entry.position - a.entry.position);
}

export default function Page() {
  const pageContext = usePageContext();
  const songId = performanceRouteId(pageContext.routeParams.id);
  const catalogQuery = usePerformanceCatalog();
  const today = usePerformanceToday();
  const [search, searchReady] = usePerformanceSearch();
  usePerformanceAnchor(Boolean(catalogQuery.data) && searchReady);
  const origin = Array.isArray(search.from) ? search.from[0] : search.from;
  const hasArchiveContext = origin === 'performances';
  const originEntry = Array.isArray(search.entry) ? search.entry[0] : search.entry;
  const returnAnchor =
    originEntry &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(originEntry)
      ? `#entry-${originEntry}`
      : '';
  const backHref = hasArchiveContext
    ? `${toAppUrl('/performances')}${searchSuffix(search, ['q', 'month', 'format', 'role', 'occasion'])}${returnAnchor}`
    : `${toAppUrl('/songs')}${searchSuffix(search)}`;
  const statFilters: StatFilters = {
    month: Array.isArray(search.month) ? (search.month[0] ?? '') : (search.month ?? ''),
    format: Array.isArray(search.format) ? (search.format[0] ?? '') : (search.format ?? ''),
    role: Array.isArray(search.role) ? (search.role[0] ?? '') : (search.role ?? ''),
    occasion: Array.isArray(search.occasion) ? (search.occasion[0] ?? '') : (search.occasion ?? '')
  };
  const hasFilterContext = Boolean(
    statFilters.month || statFilters.format || statFilters.role || statFilters.occasion
  );
  const hasStatsContext = !hasArchiveContext && hasFilterContext;
  const statsQuery = new URLSearchParams();
  if (statFilters.month) statsQuery.set('month', statFilters.month);
  if (statFilters.format) statsQuery.set('format', statFilters.format);
  if (statFilters.role) statsQuery.set('role', statFilters.role);
  const statsHref = `${toAppUrl('/stats')}${statsQuery.size ? `?${statsQuery}` : ''}`;

  if (catalogQuery.isPending) {
    return (
      <Stack gap="5" pt="2">
        <PerformanceNavigation active="songs" />
        <PerformanceState
          title="楽曲履歴を読み込んでいます"
          description="公開中の公演履歴を集計しています。"
        />
      </Stack>
    );
  }

  if (catalogQuery.isError) {
    return (
      <Stack gap="5" pt="2">
        <PerformanceNavigation active="songs" />
        <PerformanceState
          title="楽曲履歴を読み込めませんでした"
          description="時間をおいて、もう一度お試しください。"
        >
          <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
            再読み込み
          </Button>
        </PerformanceState>
        <Link href={backHref} color="fg.muted" fontSize="sm">
          {hasArchiveContext ? '公演一覧へ戻る' : '楽曲一覧へ戻る'}
        </Link>
      </Stack>
    );
  }

  const catalog = catalogQuery.data as PerformanceCatalog;
  const song = catalog.songs.find((candidate) => candidate.id === songId);

  if (!song) {
    return (
      <Stack gap="5" pt="2">
        <Metadata title="楽曲が見つかりません" helmet />
        <PerformanceNavigation active="songs" />
        <PerformanceState
          title="楽曲が見つかりません"
          description="指定された楽曲は存在しないか、公開履歴がありません。"
        >
          <Link
            href={backHref}
            display="inline-flex"
            gap="2"
            alignItems="center"
            borderColor="board.border"
            borderRadius="md"
            borderWidth="1px"
            minH="11"
            px="4"
            _hover={{ textDecoration: 'none', bgColor: 'board.tile' }}
          >
            <FaArrowLeft />
            {hasArchiveContext ? '公演一覧へ' : '楽曲一覧へ'}
          </Link>
        </PerformanceState>
      </Stack>
    );
  }

  const appearances = getAppearances(catalog, song.id, statFilters);
  const allAppearances = getAppearances(catalog, song.id, {
    month: '',
    format: '',
    role: '',
    occasion: ''
  });
  const todayOrdinal = calendarDayOrdinal(today);
  const latestAppearance = allAppearances.find((appearance) => {
    const day = calendarDayOrdinal(appearance.date);
    return (
      day !== undefined &&
      todayOrdinal !== undefined &&
      day <= todayOrdinal &&
      appearance.eventStatus !== 'cancelled' &&
      appearance.eventStatus !== 'postponed'
    );
  });
  const latestDayOrdinal = latestAppearance ? calendarDayOrdinal(latestAppearance.date) : undefined;
  const daysSinceLatest =
    todayOrdinal !== undefined && latestDayOrdinal !== undefined
      ? todayOrdinal - latestDayOrdinal
      : undefined;
  const releasedOn =
    'releasedOn' in song && typeof song.releasedOn === 'string' ? song.releasedOn : undefined;
  const releaseSource = catalog.sources.find((source) =>
    song.releaseEvidence?.some((evidence) => evidence.sourceId === source.id)
  );
  const releaseDayOrdinal = releasedOn ? calendarDayOrdinal(releasedOn) : undefined;
  const daysSinceRelease =
    todayOrdinal !== undefined &&
    releaseDayOrdinal !== undefined &&
    releaseDayOrdinal <= todayOrdinal
      ? todayOrdinal - releaseDayOrdinal
      : undefined;
  const distinctPerformances = new Set(appearances.map((appearance) => appearance.performanceId))
    .size;
  const versionCounts = appearances.reduce<Record<string, number>>((counts, appearance) => {
    const variant = appearance.entry.lengthVariant;
    if (variant !== 'unspecified' && variant !== 'full')
      counts[variant] = (counts[variant] ?? 0) + 1;
    return counts;
  }, {});

  return (
    <Stack gap="3" pt="1">
      <Metadata
        title={song.title}
        description={`${song.title}のバージョン、カバーと公演履歴。`}
        helmet
      />
      <PerformanceNavigation active="songs" />
      <HStack gap="2" justifyContent="space-between" alignItems="center" flexWrap="wrap">
        <Link href={hasStatsContext ? statsHref : backHref} color="fg.muted" fontSize="sm">
          <FaArrowLeft />{' '}
          {hasStatsContext ? '統計へ戻る' : hasArchiveContext ? '公演一覧へ' : '楽曲一覧へ'}
        </Link>
        {hasStatsContext ? (
          <Link href={backHref} color="fg.muted" fontSize="sm">
            楽曲一覧へ
          </Link>
        ) : null}
        {!hasArchiveContext ? (
          <Link href={toAppUrl('/performances')} color="accent.text" fontSize="sm">
            公演一覧を見る
          </Link>
        ) : null}
      </HStack>
      <PerformancePanel>
        <Stack gap="3">
          <PerformancePageHeading title={song.title} description={song.reading || undefined} />
          <HStack gap="4" flexWrap="wrap">
            <Text title="同じ公演内の繰り返しを含む演奏回数" fontSize="sm">
              {hasFilterContext ? '絞り込み · ' : ''}
              <strong>{appearances.length}</strong> 回演奏
            </Text>
            {distinctPerformances !== appearances.length ? (
              <Text fontSize="sm">
                <strong>{distinctPerformances}</strong> 公演
              </Text>
            ) : null}
            {song.originalArtist ? (
              <Text color="fg.muted" fontSize="sm">
                原曲：{song.originalArtist}
              </Text>
            ) : null}
          </HStack>
          {latestAppearance && daysSinceLatest !== undefined ? (
            <Text color="fg.muted" fontSize="sm">
              最終演奏{' '}
              <time dateTime={latestAppearance.date}>{formatDate(latestAppearance.date)}</time>
              {' · '}
              <strong>{daysSinceLatest}日前</strong>
            </Text>
          ) : null}
          {releasedOn && daysSinceRelease !== undefined ? (
            <Text color="fg.muted" fontSize="sm">
              発売日{' '}
              {releaseSource ? (
                <Link
                  href={releaseSource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  textDecoration="underline"
                  textUnderlineOffset="3px"
                >
                  <time dateTime={releasedOn}>{formatDate(releasedOn)}</time>
                </Link>
              ) : (
                <time dateTime={releasedOn}>{formatDate(releasedOn)}</time>
              )}
              {' · '}発売から<strong>{daysSinceRelease}日</strong>
            </Text>
          ) : null}
          {hasFilterContext ? (
            <HStack aria-label="公演の絞り込み" gap="1.5" flexWrap="wrap">
              <Text color="fg.muted" fontSize="xs">
                {hasArchiveContext ? '絞り込み' : '統計の範囲'}
              </Text>
              {statFilters.month ? <PerformanceTag>{statFilters.month}</PerformanceTag> : null}
              {statFilters.format ? (
                <PerformanceTag>
                  {EVENT_FORMAT_LABELS[statFilters.format as keyof typeof EVENT_FORMAT_LABELS] ??
                    statFilters.format}
                </PerformanceTag>
              ) : null}
              {statFilters.role ? (
                <PerformanceTag>
                  {ORGANIZER_ROLE_LABELS[statFilters.role as keyof typeof ORGANIZER_ROLE_LABELS] ??
                    statFilters.role}
                </PerformanceTag>
              ) : null}
              {statFilters.occasion ? (
                <PerformanceTag>{getOccasionLabel(statFilters.occasion)}</PerformanceTag>
              ) : null}
            </HStack>
          ) : null}
          {song.aliases.length > 0 ? (
            <Text color="fg.muted" fontSize="sm">
              別名: {song.aliases.join(' / ')}
            </Text>
          ) : null}
          {Object.keys(versionCounts).length > 0 ? (
            <Stack gap="2">
              <Text fontSize="sm" fontWeight="semibold">
                バージョン履歴
              </Text>
              <HStack gap="1.5" flexWrap="wrap">
                {Object.entries(versionCounts).map(([variant, count]) => (
                  <PerformanceTag
                    key={variant}
                    kind={
                      variant === 'half' || variant === 'one_chorus' || variant === 'short'
                        ? 'half'
                        : variant === 'full'
                          ? 'full'
                          : 'neutral'
                    }
                  >
                    {VERSION_LABELS[variant as LengthVariant]} · {count}回
                  </PerformanceTag>
                ))}
              </HStack>
            </Stack>
          ) : null}
        </Stack>
      </PerformancePanel>
      <PerformancePanel>
        <Stack id="song-appearances" gap="2.5" scrollMarginTop="20">
          <PerformancePageHeading title="公演履歴" level="section" />
          {appearances.length === 0 ? (
            <Text role="status" color="fg.muted" fontSize="sm">
              {hasFilterContext ? 'この絞り込みに公開履歴はありません。' : '公開履歴はありません。'}
            </Text>
          ) : (
            <Stack gap="0">
              {appearances.map((appearance, index) => {
                const entry = appearance.entry;
                const artistNames = getEntryArtists(catalog, entry).map((artist) => artist.name);
                const hasEntryTags =
                  Boolean(entry.tags?.length) ||
                  (entry.lengthVariant !== 'unspecified' && entry.lengthVariant !== 'full') ||
                  entry.coverStatus !== 'unknown' ||
                  entry.section !== 'main' ||
                  Boolean(entry.arrangement) ||
                  Boolean(entry.medleyGroup);
                const hasMemberCredits = entry.memberIds.length > 0 || artistNames.length > 0;
                const originalArtist =
                  entry.coverStatus === 'cover' ? song.originalArtist : undefined;
                const hasAbsence = appearance.participation.some(
                  (item) =>
                    item.actualStatus === 'absent' &&
                    (item.scope === 'event' || item.scope === `entry:${entry.id}`)
                );
                const hasMetadata =
                  hasMemberCredits ||
                  Boolean(originalArtist) ||
                  hasAbsence ||
                  resolveCostumes(catalog, appearance.costumes).length > 0;
                return (
                  <Box
                    key={`${appearance.performanceId}-${entry.id}`}
                    borderColor="board.border"
                    borderTopWidth={index === 0 ? '0' : '1px'}
                    pt="3"
                    pb={index === appearances.length - 1 ? '0' : '3'}
                  >
                    <Grid
                      gap={{ base: '2', lg: '3' }}
                      alignItems="start"
                      gridTemplateColumns={{
                        base: 'minmax(0, 1fr)',
                        lg: '180px minmax(0, 1fr) 240px'
                      }}
                    >
                      <Text
                        gridColumn={{ lg: '1' }}
                        gridRow={{ lg: '1' }}
                        color="fg.default"
                        fontSize="sm"
                        fontWeight="bold"
                        whiteSpace="nowrap"
                      >
                        <time dateTime={appearance.date}>{formatDate(appearance.date)}</time>
                      </Text>
                      <HStack
                        gap="2"
                        alignItems="center"
                        gridColumn={{ lg: '2' }}
                        gridRow={{ lg: '1' }}
                        minW="0"
                        flexWrap="wrap"
                      >
                        <Link
                          href={`${toAppUrl(performancePath({ id: appearance.performanceId, label: appearance.performanceLabel }, { date: appearance.date, title: appearance.eventTitle }))}${searchSuffix(search)}#entry-${entry.id}`}
                          color="accent.text"
                          textDecoration="underline"
                          fontSize="md"
                          fontWeight="semibold"
                          textUnderlineOffset="2px"
                          overflowWrap="anywhere"
                          _hover={{ color: 'accent.default', textDecoration: 'none' }}
                        >
                          {appearance.eventTitle}
                        </Link>
                        {hasEntryTags ? (
                          <HStack gap="1.5" flexWrap="wrap">
                            {entry.tags?.map((tag) => (
                              <PerformanceTag key={tag} kind="eventRelease">
                                {ENTRY_TAG_LABELS[tag]}
                              </PerformanceTag>
                            ))}
                            {entry.lengthVariant !== 'unspecified' &&
                            entry.lengthVariant !== 'full' &&
                            !(entry.lengthVariant === 'other' && entry.arrangement) ? (
                              <PerformanceTag
                                kind={
                                  entry.lengthVariant === 'half' ||
                                  entry.lengthVariant === 'one_chorus' ||
                                  entry.lengthVariant === 'short'
                                    ? 'half'
                                    : 'neutral'
                                }
                              >
                                {VERSION_LABELS[entry.lengthVariant]}
                              </PerformanceTag>
                            ) : null}
                            {entry.coverStatus !== 'unknown' ? (
                              <PerformanceTag
                                kind={entry.coverStatus === 'cover' ? 'cover' : 'neutral'}
                              >
                                {COVER_LABELS[entry.coverStatus]}
                              </PerformanceTag>
                            ) : null}
                            {entry.section !== 'main' ? (
                              <PerformanceTag>
                                {entry.section === 'encore' ? 'アンコール' : 'ダブルアンコール'}
                              </PerformanceTag>
                            ) : null}
                            {entry.arrangement ? (
                              <PerformanceTag>{entry.arrangement}</PerformanceTag>
                            ) : null}
                            {entry.medleyGroup ? (
                              <PerformanceTag>メドレー · {entry.medleyGroup}</PerformanceTag>
                            ) : null}
                          </HStack>
                        ) : null}
                      </HStack>
                      {appearance.venue ? (
                        <Text
                          gridColumn={{ lg: '3' }}
                          gridRow={{ lg: '1' }}
                          color="fg.muted"
                          fontSize="sm"
                          overflowWrap="anywhere"
                        >
                          {appearance.venue}
                        </Text>
                      ) : null}
                      {hasMetadata ? (
                        <Stack
                          gap="1.5"
                          gridColumn={{ base: '1', lg: '2 / -1' }}
                          gridRow={{ lg: '2' }}
                          minW="0"
                        >
                          {hasMemberCredits ? (
                            <MemberCredits
                              catalog={catalog}
                              memberIds={entry.memberIds}
                              memberScopes={entry.memberScopes}
                              artistNames={artistNames}
                            />
                          ) : null}
                          <AbsenceCredits
                            catalog={catalog}
                            participation={appearance.participation}
                            entryId={entry.id}
                          />
                          <CostumeCredits catalog={catalog} assignments={appearance.costumes} />
                          {originalArtist ? (
                            <Text color="fg.muted" fontSize="sm">
                              原曲: {originalArtist}
                            </Text>
                          ) : null}
                        </Stack>
                      ) : null}
                    </Grid>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </PerformancePanel>
    </Stack>
  );
}
