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
  daysUntil,
  useUpcomingPerformances
} from '~/features/performances/useUpcomingPerformances';
import type { PerformanceCatalog } from '~/types/performance';
import { toAppUrl } from '~/utils/url';
import { AttendButton, attendTitle } from './AttendButton';
import { RepertoireProgress } from './AttendanceSummary';
import { getAttendanceStats } from './stats';
import { UpcomingList } from './UpcomingList';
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
            <Heading as="h2" fontSize="lg">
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

export function HomeLive() {
  const { data } = usePageContext() as { data?: { homeCatalog?: PerformanceCatalog } };
  const { data: liveCatalog, isError } = usePerformanceCatalog();
  const catalog = liveCatalog ?? data?.homeCatalog;
  const fresh = useFreshPerformances(liveCatalog);
  const today = usePerformanceToday();
  const upcoming = useUpcomingPerformances().filter((item) => daysUntil(item.date, today) >= 0);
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

  return (
    <Grid
      gap="4"
      alignItems="start"
      gridTemplateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }}
    >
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
                  fresh.has(performance.id) ? (
                    <PerformanceTag kind="eventRelease">新着</PerformanceTag>
                  ) : null
                }
                action={
                  <AttendButton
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
                    display="flex"
                    rowGap="1"
                    columnGap="4"
                    pt="2"
                    fontSize="sm"
                    flexWrap="wrap"
                  >
                    {songs.map((entry, songIndex) => (
                      <styled.li key={entry.id} display="inline-flex" gap="1.5" minW="0">
                        <styled.span color="fg.muted" fontVariantNumeric="tabular-nums">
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

      <Stack gap="4">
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
              行ったライブを記録すると、聴いた曲とまだ聴いていない曲がわかります。
            </Text>
          )}
        </Section>
        {upcoming.length > 0 ? (
          <Section title="次のライブ" href="/attendance#upcoming" linkLabel="すべて見る">
            <UpcomingList
              performances={upcoming.slice(0, 3)}
              attended={attended}
              today={today}
              disabled={loading}
              onToggle={toggle}
            />
          </Section>
        ) : null}
      </Stack>
    </Grid>
  );
}
