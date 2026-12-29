import { FaArrowLeft, FaXTwitter } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Metadata } from '~/components/layout/Metadata';
import { Text } from '~/components/ui/text';
import {
  CostumeCredits,
  EventTags,
  AbsenceCredits,
  PerformancePanel,
  SourceDetails,
  PerformanceState,
  PerformanceTag,
  SetlistEntryCard
} from '~/features/performances/components';
import {
  formatDate,
  formatTime,
  getEvent,
  getPerformanceVenue,
  getPerformanceSources,
  getPublishedPerformances
} from '~/features/performances/format';
import { GroupEventPage } from '~/features/events/GroupEventPage';
import type { GroupEventDetail } from '~/features/events/events';
import { AttendButton, attendTitle } from '~/features/attendance/AttendButton';
import { useAttendanceToggle } from '~/features/attendance/useAttendanceToggle';
import { usePerformanceCatalog } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceAnchor } from '~/features/performances/usePerformanceAnchor';
import { usePerformanceSearch } from '~/features/performances/usePerformanceUrlState';
import type { PerformanceCatalog, PerformanceSource } from '~/types/performance';
import { performancePath, performanceRouteId } from '~/features/performances/urls';
import { xShareUrl } from '~/utils/share';
import { SITE_ORIGIN } from '~/components/layout/Metadata';
import { toAppUrl } from '~/utils/url';
import { isAutoPublished } from '../../../../scripts/performances/auto-publish.mjs';

function searchSuffix(search: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export default function Page() {
  const { data } = usePageContext() as { data?: { groupEvent?: GroupEventDetail } };
  return data?.groupEvent ? <GroupEventPage event={data.groupEvent} /> : <SetlistPage />;
}

function SetlistPage() {
  const pageContext = usePageContext();
  const performanceId = performanceRouteId(pageContext.routeParams.id);
  const catalogQuery = usePerformanceCatalog();
  const { attended, toggle, loading } = useAttendanceToggle();
  const [search, searchReady] = usePerformanceSearch();
  usePerformanceAnchor(Boolean(catalogQuery.data) && searchReady);
  const backHref = `${toAppUrl('/performances')}${searchSuffix(search)}`;

  if (catalogQuery.isPending) {
    return (
      <Stack gap="4">
        <PerformanceState title="公演を読み込んでいます" />
      </Stack>
    );
  }

  if (catalogQuery.isLoadingError) {
    return (
      <Stack gap="4">
        <PerformanceState title="公演を読み込めませんでした" description="もう一度お試しください。">
          <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
            再読み込み
          </Button>
        </PerformanceState>
        <Link href={backHref} color="fg.muted" fontSize="sm">
          ライブ・イベントへ戻る
        </Link>
      </Stack>
    );
  }

  const catalog = catalogQuery.data as PerformanceCatalog;
  const performance = getPublishedPerformances(catalog).find(
    (candidate) => candidate.id === performanceId
  );
  const event = performance ? getEvent(catalog, performance.eventId) : undefined;

  if (!performance || !event) {
    return (
      <Stack gap="4">
        <Metadata title="公演が見つかりません" helmet />
        <PerformanceState
          title="公演が見つかりません"
          description="未公開か、URLが間違っています。"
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
            ライブ・イベントへ
          </Link>
        </PerformanceState>
      </Stack>
    );
  }

  const eventTimes = [
    event.doorsAt ? `開場 ${formatTime(event.doorsAt)}` : undefined,
    event.startsAt ? `開演 ${formatTime(event.startsAt)}` : undefined,
    event.endsAt ? `終演予定 ${formatTime(event.endsAt)}` : undefined
  ].filter(Boolean);
  const stageStart = formatTime(performance.scheduledStart);
  const stageEnd = formatTime(performance.scheduledEnd);
  const stageTime = stageStart
    ? `出演 ${stageStart}${stageEnd ? `–${stageEnd}` : ''}`
    : stageEnd
      ? `出演終了 ${stageEnd}`
      : undefined;
  const eventSourceIds = new Set(event.evidence.map((evidence) => evidence.sourceId));
  const eventSources = catalog.sources.filter((source) => eventSourceIds.has(source.id));
  const performanceSources = getPerformanceSources(catalog, performance);
  const knownSourceUrls = new Set(
    [...eventSources, ...performanceSources].map((source) => source.url)
  );
  const additionalSources: PerformanceSource[] = [];
  if (event.eventernoteUrl && !knownSourceUrls.has(event.eventernoteUrl)) {
    additionalSources.push({
      id: `eventernote-${event.id}`,
      kind: 'eventernote',
      title: 'Eventernote',
      url: event.eventernoteUrl,
      mediaUrls: []
    });
  }
  if (event.officialUrl && !knownSourceUrls.has(event.officialUrl)) {
    additionalSources.push({
      id: `official-${event.id}`,
      kind: 'official',
      title: '公式情報',
      url: event.officialUrl,
      mediaUrls: []
    });
  }
  const footerSources = [
    ...new Map(
      [...performanceSources, ...eventSources, ...additionalSources].map((source) => [
        source.url,
        source
      ])
    ).values()
  ];
  const shareHref = xShareUrl(
    `${event.date.replaceAll('-', '/')} ${event.title}${attended.has(performance.id) ? ' に行きました' : ' セットリスト'}\n#ピュアリーモンスター`,
    new URL(toAppUrl(performancePath(performance, event)), SITE_ORIGIN).href
  );
  const durationText =
    performance.durationMinutes == null || performance.durationBasis === 'unknown'
      ? undefined
      : performance.durationBasis === 'scheduled'
        ? `予定枠: ${performance.durationMinutes}分`
        : `出演時間: ${performance.durationMinutes}分`;

  return (
    <Stack gap="4">
      <Metadata
        title={event.title}
        description={`${formatDate(event.date)} ${getPerformanceVenue(performance, event)} のセットリスト。`}
        helmet
      />
      <HStack gap="3" justifyContent="space-between">
        <Link href={backHref} color="fg.muted" fontSize="sm">
          <FaArrowLeft /> ライブ・イベントへ
        </Link>
        <Link href={toAppUrl('/songs')} color="accent.text" fontSize="sm">
          楽曲を見る
        </Link>
      </HStack>
      <Stack gap="4">
        <PerformancePanel>
          <Stack gap="2">
            <HStack gap="2.5" alignItems="baseline" flexWrap="wrap">
              <Text color="fg.default" fontSize="sm" fontWeight="semibold">
                <time dateTime={event.date}>{formatDate(event.date)}</time>
              </Text>
              {eventTimes.length > 0 ? (
                <Text color="fg.muted" fontSize="sm">
                  {eventTimes.join(' · ')}
                </Text>
              ) : null}
            </HStack>
            <Heading
              as="h1"
              textStyle="display"
              fontSize={{ base: '2xl', md: '4xl' }}
              fontWeight="900"
              lineHeight="1.35"
              overflowWrap="anywhere"
            >
              {event.title}
            </Heading>
            <HStack gap="2" alignItems="center" flexWrap="wrap">
              <Text color="fg.muted" fontSize="sm">
                {[getPerformanceVenue(performance, event), event.region]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {performance.label ? <PerformanceTag>{performance.label}</PerformanceTag> : null}
              {event.status === 'cancelled' ? <PerformanceTag>中止</PerformanceTag> : null}
              {event.status === 'postponed' ? <PerformanceTag>延期</PerformanceTag> : null}
              <EventTags event={event} />
            </HStack>
            {stageTime || durationText ? (
              <Text color="fg.muted" fontSize="xs">
                {[stageTime, durationText].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            <CostumeCredits catalog={catalog} assignments={performance.costumes} />
            <AbsenceCredits catalog={catalog} participation={performance.participation} />
            <HStack gap="2" pt="1" flexWrap="wrap">
              <AttendButton
                attended={attended.has(performance.id)}
                disabled={loading}
                title={attendTitle(performance, event)}
                onToggle={(next) => toggle(performance.id, next)}
              />
              <Button asChild size="sm" variant="outline" minH="11">
                <a href={shareHref} target="_blank" rel="noopener noreferrer">
                  <FaXTwitter />
                  Xに投稿
                </a>
              </Button>
            </HStack>
          </Stack>
        </PerformancePanel>

        <PerformancePanel>
          <Stack gap="2">
            <HStack justifyContent="space-between" alignItems="baseline">
              <Heading as="h2" fontSize="xl" fontWeight="bold">
                セットリスト
              </Heading>
              <Text color="fg.muted" fontSize="xs">
                {performance.entries.filter((entry) => entry.kind === 'song').length}曲
              </Text>
            </HStack>
            {isAutoPublished(performance) ? (
              <Text color="fg.muted" fontSize="sm">
                メンバーの投稿から自動で読み取りました。
              </Text>
            ) : null}
            {performance.entries.some((entry) => entry.kind !== 'unknown' || entry.rawTitle) ? (
              <Box>
                {performance.entries
                  .filter((entry) => entry.kind !== 'unknown' || entry.rawTitle)
                  .slice()
                  .sort((a, b) => a.position - b.position)
                  .map((entry) => (
                    <SetlistEntryCard
                      key={entry.id}
                      catalog={catalog}
                      entry={entry}
                      participation={performance.participation}
                      performanceCostumes={performance.costumes}
                      songQuery={searchSuffix(search).slice(1)}
                      songNumber={
                        performance.entries.filter(
                          (candidate) =>
                            candidate.kind === 'song' && candidate.position <= entry.position
                        ).length
                      }
                    />
                  ))}
              </Box>
            ) : (
              <PerformanceState title="セットリストはありません" />
            )}
          </Stack>
        </PerformancePanel>

        <SourceDetails sources={footerSources} manualSetlist={performance.manualSetlist} />
      </Stack>
    </Stack>
  );
}
