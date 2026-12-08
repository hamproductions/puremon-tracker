import { useEffect, useMemo } from 'react';
import { FaChevronRight, FaXmark } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Metadata } from '~/components/layout/Metadata';
import { Text } from '~/components/ui/text';
import {
  PerformanceNavigation,
  PerformancePageHeading,
  PerformancePanel,
  PerformanceState
} from '~/features/performances/components';
import {
  PerformanceSearch,
  type PerformanceSearchOption
} from '~/features/performances/PerformanceSearch';
import {
  getPublishedPerformances,
  normalizePerformanceSearch
} from '~/features/performances/format';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import { usePerformanceUrlState } from '~/features/performances/usePerformanceUrlState';
import type { PerformanceSearch as PerformanceSearchParams } from '~/features/performances/searchState';
import type { PerformanceCatalog, PerformanceSong } from '~/types/performance';
import { songPath } from '~/features/performances/urls';
import { toAppUrl } from '~/utils/url';

type SongView = 'repertoire' | 'covers';

function readParam(search: Record<string, string | string[] | undefined>, key: string) {
  const value = search[key];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function readSongFilters(search: PerformanceSearchParams): { query: string; view: SongView } {
  return {
    query: readParam(search, 'q'),
    view: readParam(search, 'view') === 'covers' ? 'covers' : 'repertoire'
  };
}

function publicSongs(catalog: PerformanceCatalog, view: SongView, today: string) {
  const appearances = new Map<string, number>();
  const coverIds = new Set<string>();
  const lastDates = new Map<string, string>();
  const events = new Map(catalog.events.map((event) => [event.id, event]));
  for (const performance of getPublishedPerformances(catalog)) {
    const event = events.get(performance.eventId);
    for (const entry of performance.entries) {
      if (entry.kind !== 'song' || !entry.songId) continue;
      appearances.set(entry.songId, (appearances.get(entry.songId) ?? 0) + 1);
      if (entry.coverStatus === 'cover') coverIds.add(entry.songId);
      if (
        event &&
        event.date <= today &&
        event.status !== 'cancelled' &&
        event.status !== 'postponed' &&
        event.date > (lastDates.get(entry.songId) ?? '')
      )
        lastDates.set(entry.songId, event.date);
    }
  }
  return catalog.songs
    .filter((song) => {
      if (!appearances.has(song.id)) return false;
      const isCover = coverIds.has(song.id) || song.repertoire === 'external';
      return view === 'covers' ? isCover : !isCover;
    })
    .sort(
      (a, b) =>
        (appearances.get(b.id) ?? 0) - (appearances.get(a.id) ?? 0) ||
        a.title.localeCompare(b.title)
    )
    .map((song) => ({
      song,
      count: appearances.get(song.id) ?? 0,
      lastDate: lastDates.get(song.id),
      daysSince: lastDates.has(song.id)
        ? Math.floor(
            (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastDates.get(song.id)}T00:00:00Z`)) /
              86400000
          )
        : undefined
    }));
}

function matchesSong(song: PerformanceSong, query: string) {
  const text = normalizePerformanceSearch(
    [song.title, song.reading, song.originalArtist, ...song.aliases].filter(Boolean).join(' ')
  );
  return text.includes(normalizePerformanceSearch(query));
}

export default function Page() {
  const catalogQuery = usePerformanceCatalog();
  const today = usePerformanceToday();
  const [filters, setFilters, filtersReady] = usePerformanceUrlState(readSongFilters);
  const { query, view } = filters;
  const setQuery = (query: string) => setFilters((current) => ({ ...current, query }));
  const setView = (view: SongView) => setFilters((current) => ({ ...current, view }));
  const catalog = catalogQuery.data;
  const songs = useMemo(
    () => (catalog ? publicSongs(catalog, view, today) : []),
    [catalog, view, today]
  );
  const searchOptions = useMemo(
    () =>
      songs.map<PerformanceSearchOption>(({ song }) => ({
        value: song.title,
        label: song.title,
        detail: [
          song.reading,
          ...song.aliases,
          song.originalArtist ? `原曲: ${song.originalArtist}` : ''
        ]
          .filter(Boolean)
          .join(' · '),
        searchText: [song.title, song.reading, song.originalArtist, ...song.aliases]
          .filter(Boolean)
          .join(' ')
      })),
    [songs]
  );
  const filtered = useMemo(
    () => songs.filter(({ song }) => matchesSong(song, query)),
    [songs, query]
  );
  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (view === 'covers') params.set('view', view);
    return params.toString();
  }, [query, view]);

  useEffect(() => {
    if (!filtersReady) return;
    const params = new URLSearchParams(window.location.search);
    params.delete('q');
    params.delete('view');
    if (query) params.set('q', query);
    if (view === 'covers') params.set('view', view);
    const suffix = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${suffix ? `?${suffix}` : ''}${window.location.hash}`
    );
  }, [query, view, filtersReady]);

  return (
    <Stack gap="3" w="full" maxW="6xl" mx="auto" pt="1">
      <Metadata
        title={view === 'covers' ? 'カバー履歴' : '楽曲'}
        description="ピュアリーモンスターの楽曲、各公演のバージョン、カバーと歌唱メンバー。"
        helmet
      />
      <PerformanceNavigation active="songs" />
      <PerformancePageHeading title={view === 'covers' ? 'カバー履歴' : '楽曲'} />
      <PerformancePanel>
        <Stack gap="2">
          <PerformanceSearch
            label="曲名・原曲アーティスト"
            value={query}
            onChange={setQuery}
            options={searchOptions}
            placeholder="曲名、読み、別名、原曲アーティスト"
          />
          <HStack gap="2" justifyContent="space-between" alignItems="center" flexWrap="wrap">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={view === 'covers'}
              onClick={() => setView(view === 'covers' ? 'repertoire' : 'covers')}
            >
              {view === 'covers' ? '楽曲へ戻る' : 'カバー履歴を見る'}
            </Button>
            {query ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setQuery('')}>
                <FaXmark />
                検索をクリア
              </Button>
            ) : null}
          </HStack>
        </Stack>
      </PerformancePanel>
      {catalogQuery.isPending ? (
        <PerformanceState
          title="楽曲を読み込んでいます"
          description="公開中の公演から楽曲を集計しています。"
        />
      ) : catalogQuery.isError ? (
        <PerformanceState
          title="楽曲を読み込めませんでした"
          description="時間をおいて、もう一度お試しください。"
        >
          <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
            再読み込み
          </Button>
        </PerformanceState>
      ) : filtered.length === 0 ? (
        <PerformanceState
          title={
            query
              ? '該当する楽曲はありません'
              : view === 'covers'
                ? '公開中のカバーはありません'
                : '公開された楽曲はまだありません'
          }
          description={
            query
              ? '曲名・別名・原曲アーティストを変えて検索してください。'
              : '公演と一緒に公開された楽曲がここに表示されます。'
          }
        />
      ) : (
        <PerformancePanel>
          <Stack gap="2">
            <Text role="status" color="fg.muted" fontSize="xs">
              {filtered.length} 曲
            </Text>
            <Text color="fg.muted" fontSize="xs">
              公開済みセットリスト内での最終披露を表示しています。
            </Text>
            <Stack gap="0">
              <Grid
                hideBelow="md"
                gap="4"
                gridTemplateColumns="minmax(0, 1fr) 180px 80px 20px"
                py="2"
                color="fg.muted"
                fontSize="xs"
              >
                <Text>楽曲</Text>
                <Text>最終披露</Text>
                <Text textAlign="right">披露回数</Text>
                <Box />
              </Grid>
              {filtered.map(({ song, count, lastDate, daysSince }, index) => (
                <Link
                  key={song.id}
                  href={`${toAppUrl(songPath(song))}${queryString ? `?${queryString}` : ''}`}
                  display="block"
                  color="fg.default"
                  textDecoration="none"
                  _hover={{ textDecoration: 'none' }}
                >
                  <Box
                    borderColor="board.border"
                    borderTopWidth={index === 0 ? '0' : '1px'}
                    w="full"
                    h="full"
                    py="3"
                    _hover={{ bgColor: 'board.tile' }}
                  >
                    <Grid
                      gap="3"
                      alignItems="center"
                      gridTemplateColumns={{
                        base: 'minmax(0, 1fr) auto 16px',
                        md: 'minmax(0, 1fr) 180px 80px 20px'
                      }}
                    >
                      <Stack gap="1" minW="0">
                        <styled.span
                          color="accent.text"
                          textDecoration="underline"
                          fontSize="md"
                          fontWeight="semibold"
                          textUnderlineOffset="3px"
                        >
                          {song.title}
                        </styled.span>
                        {song.originalArtist ? (
                          <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
                            原曲: {song.originalArtist}
                          </Text>
                        ) : null}
                        {lastDate ? (
                          <Text hideFrom="md" color="fg.muted" fontSize="xs">
                            最終 {lastDate.replaceAll('-', '/')} · {daysSince}日前
                          </Text>
                        ) : null}
                      </Stack>
                      <Stack hideBelow="md" gap="0.5">
                        {lastDate ? (
                          <>
                            <Text color="fg.muted" fontSize="sm">
                              {lastDate.replaceAll('-', '/')}
                            </Text>
                            <Text color="fg.muted" fontSize="xs">
                              {daysSince}日前
                            </Text>
                          </>
                        ) : null}
                      </Stack>
                      <Text
                        flexShrink="0"
                        fontSize="sm"
                        fontVariantNumeric="tabular-nums"
                        textAlign="right"
                      >
                        <strong>{count}</strong> 回
                      </Text>
                      <Box aria-hidden="true" color="accent.text">
                        <FaChevronRight size={12} />
                      </Box>
                    </Grid>
                  </Box>
                </Link>
              ))}
            </Stack>
          </Stack>
        </PerformancePanel>
      )}
    </Stack>
  );
}
