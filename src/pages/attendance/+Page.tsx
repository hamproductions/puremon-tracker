import { useRef, useState } from 'react';
import { FaArrowRotateRight, FaDownload, FaXTwitter } from 'react-icons/fa6';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Metadata, SITE_ORIGIN } from '~/components/layout/Metadata';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Panel } from '~/components/ui/panel';
import { Text } from '~/components/ui/text';
import { useToaster } from '~/context/ToasterContext';
import { AttendButton, attendTitle } from '~/features/attendance/AttendButton';
import { AttendancePoster } from '~/features/attendance/AttendancePoster';
import { AttendanceSummary } from '~/features/attendance/AttendanceSummary';
import {
  attendanceShareText,
  countOtherAttendance,
  getAttendanceStats
} from '~/features/attendance/stats';
import { OtherAttendance } from '~/features/attendance/OtherAttendance';
import { UpcomingList, UpcomingRows } from '~/features/attendance/UpcomingList';
import { useAttendanceToggle } from '~/features/attendance/useAttendanceToggle';
import {
  PerformancePageHeading,
  PerformancePanel,
  PerformanceState
} from '~/features/performances/components';
import {
  getEvent,
  getPerformanceVenue,
  getPublishedPerformances
} from '~/features/performances/format';
import { PerformanceRow } from '~/features/performances/PerformanceRow';
import { usePerformanceAnchor } from '~/features/performances/usePerformanceAnchor';
import { performancePath, songPath } from '~/features/performances/urls';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import {
  awaitingSetlist,
  isComing,
  useUpcomingPerformances,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import { useAuth } from '~/hooks/useAuth';
import { useMounted } from '~/hooks/useMounted';
import type { PerformanceEvent, PerformanceRecord, PerformanceSong } from '~/types/performance';
import { downloadElementAsImage, xShareUrl } from '~/utils/share';
import { toAppUrl } from '~/utils/url';

const PICK_STEP = 10;
const SONG_COUNT = 10;

function SongRow({ song, detail }: { song: PerformanceSong; detail: string }) {
  return (
    <HStack
      gap="3"
      justifyContent="space-between"
      alignItems="baseline"
      borderColor="board.border"
      borderTopWidth="1px"
      py="2.5"
      _first={{ borderTopWidth: '0' }}
    >
      <Link
        href={toAppUrl(songPath(song))}
        minW="0"
        color="fg.default"
        fontWeight="bold"
        overflowWrap="anywhere"
        _hover={{ color: 'accent.text', textDecoration: 'underline' }}
      >
        {song.title}
      </Link>
      <Text flexShrink="0" color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
        {detail}
      </Text>
    </HStack>
  );
}

function ExpandButton({
  expanded,
  total,
  onClick
}: {
  expanded: boolean;
  total: number;
  onClick: () => void;
}) {
  if (total <= SONG_COUNT) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={expanded}
      onClick={onClick}
      alignSelf="start"
      minH="10"
    >
      {expanded ? '閉じる' : `全${total}曲を見る`}
    </Button>
  );
}

export default function Page() {
  const catalogQuery = usePerformanceCatalog();
  const today = usePerformanceToday();
  const mounted = useMounted();
  const upcoming = useUpcomingPerformances();
  const { attended, toggle, synced, loading, error } = useAttendanceToggle();
  const { isConfigured, signInWithTwitter } = useAuth();
  const { toast } = useToaster();
  const posterRef = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState(false);
  const [pickCount, setPickCount] = useState(PICK_STEP);
  const [saving, setSaving] = useState(false);
  const [allHeard, setAllHeard] = useState(false);
  const [allUnheard, setAllUnheard] = useState(false);
  const catalog = catalogQuery.data;
  usePerformanceAnchor(mounted && Boolean(catalog) && !loading && upcoming.length > 0);
  const heading = (
    <>
      <Metadata
        title="参戦記録"
        description="行ったライブやイベントを記録して、聴いた曲とまだ聴いていない曲を確認。"
        helmet
      />
      <PerformancePageHeading
        title="参戦記録"
        description="行ったライブから、聴いた曲とまだ聴いていない曲を集計します。ほかのイベントは別に数えます。"
      />
    </>
  );

  if ((catalogQuery.isError && !catalog) || error) {
    return (
      <Stack gap="4">
        {heading}
        <PerformanceState title="記録を読み込めませんでした" description="もう一度お試しください。">
          <Button variant="outline" onClick={() => window.location.reload()}>
            <FaArrowRotateRight />
            再読み込み
          </Button>
        </PerformanceState>
      </Stack>
    );
  }
  if (!mounted || !catalog || loading) {
    return (
      <Stack gap="4">
        {heading}
        <PerformanceState title="記録を読み込んでいます" />
      </Stack>
    );
  }

  const stats = getAttendanceStats(catalog, attended, today);
  const published = getPublishedPerformances(catalog);
  const future = upcoming.filter((item) => isComing(item, today));
  const recent = awaitingSetlist(upcoming, today);
  const waiting = upcoming.filter(
    (item) =>
      !isComing(item, today) && item.waiting && (attended.has(item.id) || recent.includes(item))
  );
  const planned = future.filter((item) => attended.has(item.id));
  const open = future.filter((item) => !attended.has(item.id) && !item.status);
  const others =
    countOtherAttendance(attended, published, upcoming, today) > 0 ? (
      <OtherAttendance
        attended={attended}
        published={published}
        dates={upcoming}
        today={today}
        disabled={loading}
        onToggle={toggle}
      />
    ) : null;
  const years = [...new Set(stats.history.map(({ event }) => event.date.slice(0, 4)))];

  const saveImage = async () => {
    if (!posterRef.current) return;
    setSaving(true);
    try {
      await downloadElementAsImage(
        posterRef.current,
        'puremon-attendance.png',
        getComputedStyle(posterRef.current).backgroundColor
      );
      toast({ title: '画像を保存しました', type: 'success' });
    } catch {
      toast({ title: '画像の保存に失敗しました', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const row = (performance: PerformanceRecord, event: PerformanceEvent) => (
    <PerformanceRow
      key={performance.id}
      date={event.date}
      detail={[
        performance.label,
        `${performance.entries.filter((entry) => entry.kind === 'song').length}曲`
      ]
        .filter(Boolean)
        .join(' · ')}
      title={event.title}
      venue={getPerformanceVenue(performance, event)}
      href={toAppUrl(performancePath(performance, event))}
      action={
        <AttendButton
          compact
          attended={attended.has(performance.id)}
          title={attendTitle(performance, event)}
          onToggle={(next) => {
            if (stats.history.length === 0) setPicking(true);
            toggle(performance.id, next);
          }}
        />
      }
    />
  );

  const finishPicking = () => {
    setPicking(false);
    window.scrollTo({ top: 0 });
  };

  const syncNotice =
    !synced && isConfigured && attended.size > 0 ? (
      <HStack gap="3" justifyContent="space-between" flexWrap="wrap">
        <Text color="fg.muted" fontSize="sm">
          記録はこの端末だけに保存されています。ログインするとほかの端末でも見られます。
        </Text>
        <Button size="sm" variant="outline" onClick={() => void signInWithTwitter()}>
          <FaXTwitter />
          ログインして同期
        </Button>
      </HStack>
    ) : null;

  const upcomingPanel = (title: string, performances: UpcomingPerformance[], id?: string) =>
    performances.length > 0 ? (
      <Box id={id} scrollMarginTop="4">
        <PerformancePanel>
          <Stack gap="3">
            <PerformancePageHeading title={title} level="section" />
            <UpcomingList
              performances={performances}
              attended={attended}
              today={today}
              disabled={loading}
              onToggle={toggle}
            />
          </Stack>
        </PerformancePanel>
      </Box>
    ) : null;
  const plannedPanel = upcomingPanel('行く予定', planned);
  const openPanel = upcomingPanel('これからの予定', open, 'upcoming');

  if (picking || stats.history.length === 0) {
    return (
      <Stack gap="4">
        {heading}
        <PerformancePanel>
          <Stack gap="3">
            <HStack
              zIndex="10"
              position="sticky"
              top="14"
              gap="3"
              justifyContent="space-between"
              alignItems="center"
              minH="12"
              py="1"
              bgColor="board.panelSolid"
            >
              <PerformancePageHeading title="行ったライブを選ぶ" level="section" />
              {stats.history.length > 0 ? (
                <Button size="sm" onClick={finishPicking} flexShrink="0">
                  {stats.history.length}公演の記録を見る
                </Button>
              ) : null}
            </HStack>
            <Box>
              <UpcomingRows
                performances={[...waiting].reverse()}
                attended={attended}
                today={today}
                disabled={loading}
                onToggle={toggle}
              />
              {published.slice(0, pickCount).map((performance) => {
                const event = getEvent(catalog, performance.eventId);
                return event ? row(performance, event) : null;
              })}
            </Box>
            <HStack gap="4" flexWrap="wrap">
              {published.length > pickCount ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPickCount((count) => count + PICK_STEP)}
                >
                  前のライブをもっと見る
                </Button>
              ) : null}
              <Link
                href={toAppUrl('/performances')}
                color="accent.text"
                fontSize="sm"
                fontWeight="bold"
              >
                会場や月で探す
              </Link>
            </HStack>
          </Stack>
        </PerformancePanel>
        {others}
        {plannedPanel}
        {openPanel}
        {syncNotice}
      </Stack>
    );
  }

  return (
    <Stack gap="4">
      {heading}
      <Stack gap="3">
        <Panel p="0" overflow="hidden">
          <AttendanceSummary stats={stats} />
          <AttendancePoster ref={posterRef} stats={stats} />
          <HStack gap="2" px="4" pb="4" flexWrap="wrap">
            <Button asChild size="sm">
              <a
                href={xShareUrl(
                  attendanceShareText(stats),
                  new URL(toAppUrl('/'), SITE_ORIGIN).href
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FaXTwitter />
                Xに投稿
              </a>
            </Button>
            <Button size="sm" variant="outline" loading={saving} onClick={() => void saveImage()}>
              <FaDownload />
              画像で保存
            </Button>
          </HStack>
        </Panel>
        {syncNotice}
      </Stack>
      {plannedPanel}
      {upcomingPanel('セットリスト未掲載', waiting)}
      <Stack gap="4" flexDirection={{ base: 'column', lg: 'row' }} alignItems="start">
        {stats.unheard.length > 0 ? (
          <Box flex="1" w="full" minW="0">
            <PerformancePanel>
              <Stack gap="2">
                <PerformancePageHeading
                  title={`まだ聴いていないオリジナル曲 ${stats.unheard.length}`}
                  description="披露回数の多い順"
                  level="section"
                />
                <Box>
                  {stats.unheard
                    .slice(0, allUnheard ? undefined : SONG_COUNT)
                    .map(({ song, performanceCount, latest }) => (
                      <SongRow
                        key={song.id}
                        song={song}
                        detail={`${performanceCount}公演 · 最終${latest.daysSince}日前`}
                      />
                    ))}
                </Box>
                <ExpandButton
                  expanded={allUnheard}
                  total={stats.unheard.length}
                  onClick={() => setAllUnheard((value) => !value)}
                />
              </Stack>
            </PerformancePanel>
          </Box>
        ) : null}
        <Box flex="1" w="full" minW="0">
          <PerformancePanel>
            <Stack gap="2">
              <PerformancePageHeading
                title={`聴いたオリジナル曲 ${stats.heard.length}`}
                description="聴いた公演の多い順"
                level="section"
              />
              <Box>
                {stats.heard.slice(0, allHeard ? undefined : SONG_COUNT).map(({ song, count }) => (
                  <SongRow key={song.id} song={song} detail={`${count}公演`} />
                ))}
              </Box>
              <ExpandButton
                expanded={allHeard}
                total={stats.heard.length}
                onClick={() => setAllHeard((value) => !value)}
              />
            </Stack>
          </PerformancePanel>
        </Box>
      </Stack>
      {openPanel}
      <PerformancePanel>
        <Stack gap="4">
          <HStack justifyContent="space-between" alignItems="baseline">
            <PerformancePageHeading title="行ったライブ" level="section" />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPicking(true);
                window.scrollTo({ top: 0 });
              }}
              flexShrink="0"
            >
              ライブを追加
            </Button>
          </HStack>
          {years.map((year) => {
            const records = stats.history.filter(({ event }) => event.date.startsWith(year));
            return (
              <Stack key={year} gap="2">
                <styled.h3 fontSize="sm" fontWeight="semibold">
                  {year}年
                  <styled.span ml="2" color="fg.muted" fontWeight="normal">
                    {records.length}公演
                  </styled.span>
                </styled.h3>
                <Box>{records.map(({ performance, event }) => row(performance, event))}</Box>
              </Stack>
            );
          })}
        </Stack>
      </PerformancePanel>
      {others}
    </Stack>
  );
}
