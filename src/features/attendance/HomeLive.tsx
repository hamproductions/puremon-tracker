import type { ReactNode } from 'react';
import { usePageContext } from 'vike-react/usePageContext';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { PerformancePanel, PerformanceTag } from '~/features/performances/components';
import {
  getEvent,
  getPerformanceTimeLabel,
  getPerformanceVenue,
  getPublishedPerformances,
  getSongTitle
} from '~/features/performances/format';
import { PerformanceRow } from '~/features/performances/PerformanceRow';
import { performancePath } from '~/features/performances/urls';
import { useFreshPerformances } from '~/features/performances/useFreshPerformances';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import {
  awaitingSetlist,
  isComing,
  recentOtherEvents,
  useUpcomingPerformancesQuery
} from '~/features/performances/useUpcomingPerformances';
import type { PerformanceCatalog } from '~/types/performance';
import { toAppUrl } from '~/utils/url';
import { AttendButton, attendTitle } from './AttendButton';
import { NextLive } from './NextLive';
import { RepertoireProgress } from './AttendanceSummary';
import { isAutoPublished } from '../../../scripts/performances/auto-publish.mjs';
import { countOtherAttendance, getAttendanceStats } from './stats';
import { UpcomingList, UpcomingRows } from './UpcomingList';
import { useAttendanceToggle } from './useAttendanceToggle';

const LATEST_COUNT = 3;
const LATEST_LIMIT = 6;

function Section({
  title,
  badge,
  href,
  linkLabel,
  children
}: {
  title: string;
  badge?: ReactNode;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
}) {
  return (
    <PerformancePanel>
      <Stack gap="3">
        <HStack gap="2" justifyContent="space-between" alignItems="center">
          <HStack gap="2" minW="0" flexWrap="wrap">
            <Heading as="h2" fontSize="xl" fontWeight="bold">
              {title}
            </Heading>
            {badge}
          </HStack>
          {href ? (
            <Link
              href={toAppUrl(href)}
              flexShrink="0"
              color="accent.text"
              fontSize="sm"
              fontWeight="bold"
            >
              {linkLabel}
            </Link>
          ) : null}
        </HStack>
        {children}
      </Stack>
    </PerformancePanel>
  );
}

export function HomeLive({ children }: { children?: ReactNode }) {
  const { data } = usePageContext() as { data?: { homeCatalog?: PerformanceCatalog } };
  const { data: liveCatalog, isError } = usePerformanceCatalog();
  const catalog = liveCatalog ?? data?.homeCatalog;
  const fresh = useFreshPerformances(liveCatalog);
  const today = usePerformanceToday();
  const upcomingQuery = useUpcomingPerformancesQuery();
  const dates = upcomingQuery.data ?? [];
  const upcoming = dates.filter((item) => isComing(item, today) && !item.status);
  const [next, ...following] = upcoming;
  const awaiting = awaitingSetlist(dates, today).slice(0, LATEST_COUNT);
  const recentOthers = recentOtherEvents(dates, today).slice(0, LATEST_COUNT);
  const { attended, toggle, loading, error } = useAttendanceToggle();

  if (!catalog || catalog.performances.length === 0) return null;

  const published = getPublishedPerformances(catalog);
  const latest = published
    .filter((performance, index) => index < LATEST_COUNT || fresh.has(performance.id))
    .slice(0, LATEST_LIMIT);
  const stats =
    liveCatalog && !loading && !error
      ? getAttendanceStats(liveCatalog, attended, today)
      : undefined;

  const attendedOthers =
    stats && upcomingQuery.isSuccess ? countOtherAttendance(attended, published, dates, today) : 0;

  const showNext = upcomingQuery.isPending || upcomingQuery.isLoadingError || Boolean(next);

  return (
    <Grid
      gap={{ base: '2', md: '4' }}
      alignItems="start"
      gridTemplateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 7fr) minmax(0, 5fr)' }}
    >
      {showNext ? (
        <NextLive
          performance={next}
          failed={upcomingQuery.isLoadingError}
          today={today}
          attended={next ? attended.has(next.id) : false}
          disabled={loading}
          onToggle={toggle}
        />
      ) : null}
      {following.length > 0 ? (
        <Section title="そのあとの予定" href="/attendance#upcoming" linkLabel="すべて見る">
          <UpcomingList
            performances={following.slice(0, 2)}
            attended={attended}
            today={today}
            disabled={loading}
            onToggle={toggle}
          />
        </Section>
      ) : null}
      <Section
        title="最新のセットリスト"
        badge={
          fresh.size > 0 ? (
            <PerformanceTag kind="eventRelease">前回から+{fresh.size}公演</PerformanceTag>
          ) : null
        }
        href="/performances"
        linkLabel="すべて見る"
      >
        <Box>
          <UpcomingRows
            performances={awaiting}
            attended={attended}
            today={today}
            disabled={loading}
            onToggle={toggle}
          />
          {latest.map((performance, index) => {
            const event = getEvent(catalog, performance.eventId);
            if (!event) return null;
            const songs = performance.entries
              .filter((entry) => entry.kind === 'song')
              .sort((a, b) => a.position - b.position);
            return (
              <PerformanceRow
                key={performance.id}
                date={event.date}
                detail={[getPerformanceTimeLabel(performance, event), performance.label]
                  .filter(Boolean)
                  .join(' · ')}
                title={event.title}
                venue={getPerformanceVenue(performance, event)}
                href={toAppUrl(performancePath(performance, event))}
                badge={
                  <>
                    {fresh.has(performance.id) ? (
                      <PerformanceTag kind="eventRelease">新着</PerformanceTag>
                    ) : null}
                    {isAutoPublished(performance) ? (
                      <PerformanceTag>自動読み取り</PerformanceTag>
                    ) : null}
                  </>
                }
                action={
                  <AttendButton
                    compact
                    attended={attended.has(performance.id)}
                    disabled={loading}
                    title={attendTitle(performance, event)}
                    onToggle={(next) => toggle(performance.id, next)}
                  />
                }
              >
                {index === 0 && songs.length > 0 ? (
                  <styled.ol
                    aria-label="セットリスト"
                    columnGap="6"
                    pt="3"
                    columnCount={{ base: 1, sm: songs.length > 5 ? 2 : 1 }}
                  >
                    {songs.map((entry, songIndex) => (
                      <styled.li
                        key={entry.id}
                        display="grid"
                        gap="3"
                        alignItems="baseline"
                        gridTemplateColumns={{
                          base: '3rem minmax(0, 1fr)',
                          sm: '1.5rem minmax(0, 1fr)'
                        }}
                        py="1"
                        fontWeight="medium"
                        breakInside="avoid"
                      >
                        <styled.span
                          color="fg.muted"
                          fontSize="sm"
                          fontWeight="900"
                          fontVariantNumeric="tabular-nums"
                          textAlign={{ base: 'center', sm: 'left' }}
                        >
                          {songIndex + 1}
                        </styled.span>
                        {getSongTitle(catalog, entry)}
                      </styled.li>
                    ))}
                  </styled.ol>
                ) : null}
              </PerformanceRow>
            );
          })}
        </Box>
      </Section>
      <Stack gap={{ base: '2', md: '4' }}>
        {recentOthers.length > 0 ? (
          <Section title="最近のイベント" href="/performances#other" linkLabel="すべて見る">
            <UpcomingList
              performances={recentOthers}
              attended={attended}
              today={today}
              disabled={loading}
              onToggle={toggle}
            />
          </Section>
        ) : null}
        <Section title="参戦記録" href="/attendance" linkLabel="記録を見る">
          {!stats ? (
            <Text color="fg.muted" fontSize="sm">
              {error || isError ? '記録を読み込めませんでした。' : '記録を読み込んでいます'}
            </Text>
          ) : stats.history.length > 0 ? (
            <Stack gap="2">
              <Text fontSize="sm" fontVariantNumeric="tabular-nums">
                <strong>{stats.history.length}</strong>公演で、オリジナル
                <strong>{stats.repertoireTotal}</strong>曲のうち
                <strong>{stats.heard.length}</strong>曲を聴きました
              </Text>
              <RepertoireProgress stats={stats} />
              {stats.unheard[0] ? (
                <Text color="fg.muted" fontSize="xs">
                  まだ聴いていない曲：
                  {stats.unheard
                    .slice(0, 3)
                    .map(({ song }) => song.title)
                    .join('、')}
                  {stats.unheard.length > 3 ? ` ほか${stats.unheard.length - 3}曲` : ''}
                </Text>
              ) : null}
            </Stack>
          ) : (
            <Text color="fg.muted" fontSize="sm">
              行ったライブを記録すると、聴いた曲とまだ聴いていない曲がわかります。ログインするとほかの端末でも見られます。
            </Text>
          )}
          {attendedOthers > 0 ? (
            <Text fontSize="sm" fontVariantNumeric="tabular-nums">
              {stats?.history.length ? 'ほかに、' : ''}セトリのないライブやイベント{' '}
              <strong>{attendedOthers}</strong>件
            </Text>
          ) : null}
        </Section>
        {children}
      </Stack>
    </Grid>
  );
}
