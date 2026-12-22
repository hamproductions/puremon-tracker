import { useEffect, useMemo, useState } from 'react';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import {
  CostumeCredits,
  EventTags,
  AbsenceCredits,
  PerformancePanel,
  SetlistEntryCard,
  SourceDetails
} from '~/features/performances/components';
import {
  getPerformanceSources,
  getPerformanceTimeLabel,
  getPerformanceVenue,
  sourceUrlIsHttp
} from '~/features/performances/format';
import { AttendButton, attendTitle } from '~/features/attendance/AttendButton';
import type {
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceRecord,
  PerformanceSource
} from '~/types/performance';
import { performancePath } from '~/features/performances/urls';
import { toAppUrl } from '~/utils/url';

interface ArchiveRecord {
  performance: PerformanceRecord;
  event: PerformanceEvent;
}

export function PerformanceArchive({
  catalog,
  performances,
  queryString,
  attended,
  attendanceLoading,
  onToggleAttended,
  onOpenPerformance
}: {
  catalog: PerformanceCatalog;
  performances: PerformanceRecord[];
  queryString: string;
  attended: ReadonlySet<string>;
  attendanceLoading: boolean;
  onToggleAttended: (id: string, attended: boolean) => void;
  onOpenPerformance: () => void;
}) {
  const eventById = useMemo(
    () => new Map(catalog.events.map((event) => [event.id, event])),
    [catalog.events]
  );
  const records = useMemo(
    () =>
      performances.flatMap((performance) => {
        const event = eventById.get(performance.eventId);
        return event ? [{ performance, event }] : [];
      }),
    [eventById, performances]
  );
  const [activeMonth, setActiveMonth] = useState('');
  const years = useMemo(() => {
    const grouped = new Map<string, Map<string, ArchiveRecord[]>>();
    for (const record of records) {
      const year = record.event.date.slice(0, 4);
      const month = record.event.date.slice(0, 7);
      const months = grouped.get(year) ?? new Map<string, ArchiveRecord[]>();
      const monthRecords = months.get(month) ?? [];
      monthRecords.push(record);
      months.set(month, monthRecords);
      grouped.set(year, months);
    }
    return [...grouped.entries()];
  }, [records]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveMonth(visible[0].target.id.replace('archive-', ''));
      },
      { rootMargin: '-112px 0px -60% 0px' }
    );
    for (const [, months] of years)
      for (const month of months.keys()) {
        const section = document.getElementById(`archive-${month}`);
        if (section) observer.observe(section);
      }
    return () => observer.disconnect();
  }, [years]);

  return (
    <Grid
      gap="4"
      alignItems="start"
      gridTemplateColumns={{ base: 'minmax(0, 1fr)', md: '120px minmax(0, 1fr)' }}
    >
      <Box
        as="nav"
        aria-label="公演年月"
        zIndex="20"
        position="sticky"
        top={{ base: '14', md: '20' }}
        alignSelf="start"
        maxH={{ md: 'calc(100dvh - 6rem)' }}
        pb="2"
        bgColor="board.canvas"
        overflowX="auto"
        overflowY={{ md: 'auto' }}
      >
        <Stack gap="3" flexDirection={{ base: 'row', md: 'column' }}>
          {years.map(([year, months]) => (
            <Stack
              key={year}
              gap="1"
              flexDirection={{ base: 'row', md: 'column' }}
              alignItems={{ base: 'center', md: 'stretch' }}
            >
              <Text flexShrink="0" px="2" color="fg.muted" fontSize="sm" fontWeight="semibold">
                {year}
              </Text>
              {Array.from(months.entries()).map(([month, monthRecords]) => (
                <Link
                  key={month}
                  href={`#archive-${month}`}
                  aria-current={activeMonth === month ? 'location' : undefined}
                  aria-label={`${year}年${Number(month.slice(5))}月 ${monthRecords.length}公演`}
                  display="flex"
                  gap="2"
                  flexShrink="0"
                  justifyContent="space-between"
                  alignItems="center"
                  borderRadius="md"
                  minH="10"
                  px="2"
                  color="accent.text"
                  fontSize="sm"
                  fontWeight={activeMonth === month ? 'semibold' : 'normal'}
                  bgColor={activeMonth === month ? 'accent.subtle' : undefined}
                  whiteSpace="nowrap"
                  _hover={{ bgColor: 'board.tile', textDecoration: 'none' }}
                >
                  {Number(month.slice(5))}月
                  <Text as="span" hideBelow="md" color="fg.muted" fontSize="xs">
                    {monthRecords.length}
                  </Text>
                </Link>
              ))}
            </Stack>
          ))}
        </Stack>
      </Box>
      <Stack gap="3" minW="0">
        {years.map(([year, months]) => (
          <PerformancePanel key={year}>
            <Stack gap="2">
              <Heading as="h2" color="accent.text" fontSize="lg" fontVariantNumeric="tabular-nums">
                {year}
              </Heading>
              {Array.from(months.entries()).map(([month, monthRecords], index) => (
                <Box
                  key={month}
                  id={`archive-${month}`}
                  pt={index === 0 ? '0' : '3'}
                  scrollMarginTop={{ base: '28', md: '20' }}
                >
                  <HStack
                    justifyContent="space-between"
                    alignItems="baseline"
                    borderColor="board.border"
                    py="1.5"
                  >
                    <Heading as="h3" fontSize="sm">
                      {Number(month.slice(5))}月
                    </Heading>
                    <Text color="fg.muted" fontSize="xs">
                      {monthRecords.length}公演
                    </Text>
                  </HStack>
                  <Stack gap="0">
                    {monthRecords.map((record) => (
                      <ArchivePerformance
                        key={record.performance.id}
                        catalog={catalog}
                        record={record}
                        queryString={queryString}
                        attended={attended.has(record.performance.id)}
                        attendanceLoading={attendanceLoading}
                        onToggleAttended={onToggleAttended}
                        onOpenPerformance={onOpenPerformance}
                      />
                    ))}
                  </Stack>
                </Box>
              ))}
            </Stack>
          </PerformancePanel>
        ))}
      </Stack>
    </Grid>
  );
}

function ArchivePerformance({
  catalog,
  record,
  queryString,
  attended,
  attendanceLoading,
  onToggleAttended,
  onOpenPerformance
}: {
  catalog: PerformanceCatalog;
  record: ArchiveRecord;
  queryString: string;
  attended: boolean;
  attendanceLoading: boolean;
  onToggleAttended: (id: string, attended: boolean) => void;
  onOpenPerformance: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { event, performance } = record;
  const anchorId = `performance-${performance.id}`;
  useEffect(() => {
    const revealLinkedEntry = () => {
      const targetId = window.location.hash.slice(1);
      if (
        targetId !== anchorId &&
        !performance.entries.some((entry) => targetId === `entry-${entry.id}`)
      )
        return;
      setOpen(true);
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          document.getElementById(targetId)?.scrollIntoView({ block: 'start' })
        )
      );
    };
    revealLinkedEntry();
    window.addEventListener('hashchange', revealLinkedEntry);
    return () => window.removeEventListener('hashchange', revealLinkedEntry);
  }, [anchorId, performance.entries]);
  const eventTime = getPerformanceTimeLabel(performance, event);
  const songCount = performance.entries.filter((entry) => entry.kind === 'song').length;
  const detailHref = `${toAppUrl(performancePath(performance, event))}${queryString ? `?${queryString}` : ''}`;
  const sources = getArchiveSources(catalog, performance, event);
  const visibleEntries = performance.entries
    .filter((entry) => entry.kind !== 'unknown' || entry.rawTitle)
    .slice()
    .sort((a, b) => a.position - b.position);

  return (
    <Box
      as="article"
      id={anchorId}
      position="relative"
      borderColor="board.border"
      borderBottomWidth="1px"
      scrollMarginTop={{ base: '28', md: '20' }}
    >
      <styled.details
        open={open}
        onToggle={(toggleEvent) => {
          const nextOpen = toggleEvent.currentTarget.open;
          if (nextOpen === open) return;
          setOpen(nextOpen);
          const hash = nextOpen
            ? `#${anchorId}`
            : window.location.hash === `#${anchorId}`
              ? ''
              : window.location.hash;
          window.history.replaceState(
            window.history.state,
            '',
            `${window.location.pathname}${window.location.search}${hash}`
          );
        }}
      >
        <styled.summary cursor="pointer" py="3" pr="24" listStyle="none">
          <Stack
            display={{ base: 'flex', md: 'grid' }}
            gap={{ base: '2', md: '3' }}
            alignItems={{ md: 'center' }}
            gridTemplateColumns={{ md: '164px minmax(0, 1fr) minmax(180px, 0.5fr) 56px' }}
            minH={{ md: '9' }}
          >
            <Heading
              as="h4"
              gridColumn={{ md: '2' }}
              gridRow={{ md: '1' }}
              fontSize="md"
              lineHeight="1.5"
              overflowWrap="anywhere"
            >
              {event.title}
            </Heading>
            <HStack
              display={{ base: 'flex', md: 'contents' }}
              gap="2"
              justifyContent="space-between"
              alignItems="baseline"
            >
              <Text
                display="flex"
                gridColumn={{ md: '1' }}
                gridRow={{ md: '1' }}
                rowGap="0.5"
                columnGap="2"
                color="fg.default"
                fontSize="sm"
                fontWeight="semibold"
                flexWrap="wrap"
              >
                <time dateTime={event.date}>{compactDate(event.date)}</time>
                {eventTime ? (
                  <styled.span color="fg.muted" fontSize="xs" whiteSpace="nowrap">
                    {eventTime}
                  </styled.span>
                ) : null}
              </Text>
              <Text
                flexShrink="0"
                gridColumn={{ md: '4' }}
                gridRow={{ md: '1' }}
                color="fg.muted"
                fontSize="xs"
                textAlign={{ md: 'right' }}
              >
                {songCount}曲 <styled.span aria-hidden="true">{open ? '−' : '＋'}</styled.span>
              </Text>
            </HStack>
            <HStack
              gap="2"
              alignItems="center"
              gridColumn={{ md: '3' }}
              gridRow={{ md: '1' }}
              flexWrap="wrap"
            >
              <Text color="fg.muted" fontSize="sm">
                {[getPerformanceVenue(performance, event), event.region]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {performance.label ? (
                <Text color="fg.muted" fontSize="xs">
                  {performance.label}
                </Text>
              ) : null}
              <EventTags event={event} />
              <AbsenceCredits catalog={catalog} participation={performance.participation} />
            </HStack>
          </Stack>
        </styled.summary>
        {open ? (
          <Box pb="2">
            <CostumeCredits catalog={catalog} assignments={performance.costumes} />
            {visibleEntries.length > 0 ? (
              <Box>
                {visibleEntries.map((entry) => (
                  <SetlistEntryCard
                    key={entry.id}
                    catalog={catalog}
                    entry={entry}
                    participation={performance.participation}
                    performanceCostumes={performance.costumes}
                    songQuery={queryString}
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
              <Text py="2" color="fg.muted" fontSize="sm">
                セットリストはありません
              </Text>
            )}
          </Box>
        ) : null}
      </styled.details>
      <Box position="absolute" top="2.5" right="0">
        <AttendButton
          attended={attended}
          disabled={attendanceLoading}
          title={attendTitle(performance, event)}
          onToggle={(next) => onToggleAttended(performance.id, next)}
        />
      </Box>
      {open ? (
        <Stack gap="2" pb="3">
          <Link
            href={detailHref}
            onClick={onOpenPerformance}
            color="accent.text"
            fontSize="xs"
            fontWeight="semibold"
          >
            公演ページを見る
          </Link>
          <SourceDetails sources={sources} manualSetlist={performance.manualSetlist} />
        </Stack>
      ) : null}
    </Box>
  );
}

function getArchiveSources(
  catalog: PerformanceCatalog,
  performance: PerformanceRecord,
  event: PerformanceEvent
): PerformanceSource[] {
  const sourceIds = new Set(getPerformanceSources(catalog, performance).map((source) => source.id));
  for (const evidence of event.evidence) sourceIds.add(evidence.sourceId);
  const sources = catalog.sources.filter((source) => sourceIds.has(source.id));
  const knownUrls = new Set(sources.map((source) => source.url));
  const extraSources: PerformanceSource[] = [];
  if (event.eventernoteUrl && !knownUrls.has(event.eventernoteUrl)) {
    extraSources.push({
      id: `eventernote-${event.id}`,
      kind: 'eventernote',
      title: 'Eventernote',
      url: event.eventernoteUrl,
      mediaUrls: []
    });
  }
  if (event.officialUrl && !knownUrls.has(event.officialUrl)) {
    extraSources.push({
      id: `official-${event.id}`,
      kind: 'official',
      title: '公式情報',
      url: event.officialUrl,
      mediaUrls: []
    });
  }
  const uniqueSources = new Map<string, PerformanceSource>();
  for (const source of [...sources, ...extraSources]) {
    if (sourceUrlIsHttp(source.url)) uniqueSources.set(source.url, source);
  }
  return [...uniqueSources.values()];
}

function compactDate(value: string) {
  return new Intl.DateTimeFormat('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'Asia/Tokyo'
  }).format(new Date(`${value}T12:00:00+09:00`));
}
