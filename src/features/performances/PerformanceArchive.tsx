import { useEffect, useMemo, useState } from 'react';
import { FaChevronDown } from 'react-icons/fa6';
import { Box, Grid, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { ArchiveEvent, MediaGroup } from '~/features/events/ArchiveEvent';
import type { GroupEvent } from '~/features/events/events';
import { ArchiveMonth } from '~/features/performances/ArchiveMonth';
import { ArchivePerformance } from '~/features/performances/ArchivePerformance';
import {
  groupByMonth,
  monthCount,
  type ArchiveMonthData
} from '~/features/performances/archiveYears';
import { PerformancePanel } from '~/features/performances/components';
import type { PerformanceCatalog, PerformanceRecord } from '~/types/performance';

const OPEN_MONTHS = 2;
/** A search with more dates than this opens only the latest months, so that typing stays fast. */
const OPEN_ALL_LIMIT = 60;

/** A year that the page did not bring, and what opening it adds. */
export interface PendingYear {
  year: number;
  lives: number;
  media: number;
}

export function PerformanceArchive({
  catalog,
  performances,
  events,
  pendingYears,
  openedYears,
  loadingYears,
  onOpenYear,
  queryString,
  attended,
  attendanceLoading,
  onToggleAttended,
  onOpenPerformance
}: {
  catalog: PerformanceCatalog;
  performances: PerformanceRecord[];
  events: GroupEvent[];
  pendingYears: PendingYear[];
  openedYears: number[];
  loadingYears: boolean;
  onOpenYear: (year: number) => void;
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
  const { years, known } = useMemo(() => {
    const known = new Map<string, number>();
    const records = performances.flatMap((performance) => {
      const event = eventById.get(performance.eventId);
      return event ? [{ performance, event }] : [];
    });
    const grouped = new Map<string, ArchiveMonthData[]>();
    const unopened = new Set(pendingYears.map(({ year }) => String(year)));
    for (const month of groupByMonth(records, events)) {
      const year = month.month.slice(0, 4);
      // Of a year that is not here yet, only months with setlists stand alone. The others come with the rest of it.
      if (unopened.has(year) && month.records.length === 0) {
        known.set(year, (known.get(year) ?? 0) + month.items.length);
        continue;
      }
      grouped.set(year, [...(grouped.get(year) ?? []), month]);
    }
    for (const { year } of pendingYears)
      if (!grouped.has(String(year))) grouped.set(String(year), []);
    return {
      known,
      years: [...grouped.entries()].sort(([a], [b]) => b.localeCompare(a))
    };
  }, [eventById, performances, events, pendingYears]);
  const pending = new Map(pendingYears.map((item) => [String(item.year), item]));
  const isFolded = (year: string, months: ArchiveMonthData[]) =>
    pending.has(year) &&
    !openedYears.includes(Number(year)) &&
    !months.some(({ records }) => records.length > 0);
  const recentMonths = new Set(
    years.flatMap(([, months]) => months.map(({ month }) => month)).slice(0, OPEN_MONTHS)
  );
  const openAll = Boolean(queryString) && events.length <= OPEN_ALL_LIMIT;
  const [activeMonth, setActiveMonth] = useState('');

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
      for (const { month } of months) {
        const section = document.getElementById(`archive-${month}`);
        if (section) observer.observe(section);
      }
    return () => observer.disconnect();
  }, [years]);

  const marks = { attended, disabled: attendanceLoading, onToggle: onToggleAttended };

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
          {years.map(([year, months]) =>
            isFolded(year, months) ? (
              <YearLink key={year} year={year} onOpen={() => onOpenYear(Number(year))} />
            ) : (
              <Stack
                key={year}
                gap="1"
                flexDirection={{ base: 'row', md: 'column' }}
                alignItems={{ base: 'center', md: 'stretch' }}
              >
                <Text flexShrink="0" px="2" color="fg.muted" fontSize="sm" fontWeight="semibold">
                  {year}
                </Text>
                {months.map(({ month, items, media, count }) => (
                  <Link
                    key={month}
                    href={`#archive-${month}`}
                    onClick={() => {
                      const section = document.getElementById(`archive-${month}`);
                      if (section instanceof HTMLDetailsElement) section.open = true;
                    }}
                    aria-current={activeMonth === month ? 'location' : undefined}
                    aria-label={`${year}年${Number(month.slice(5))}月 ${count}`}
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
                    bgColor={activeMonth === month ? 'accent.muted' : undefined}
                    whiteSpace="nowrap"
                    _hover={{ bgColor: 'board.tile', textDecoration: 'none' }}
                  >
                    {Number(month.slice(5))}月
                    <Text as="span" hideBelow="md" color="fg.muted" fontSize="xs">
                      {items.length || media.length}
                    </Text>
                  </Link>
                ))}
              </Stack>
            )
          )}
        </Stack>
      </Box>
      <Stack gap="3" minW="0">
        {years.map(([year, months]) => {
          const { lives = 0, media: broadcasts = 0 } = pending.get(year) ?? {};
          const others = known.get(year) ?? 0;
          const missing = lives + others + broadcasts;
          const isOpened = openedYears.includes(Number(year));
          if (isFolded(year, months))
            return (
              <FoldedYear
                key={year}
                year={year}
                count={monthCount(lives, others, broadcasts)}
                onOpen={() => onOpenYear(Number(year))}
              />
            );
          return (
            <Box key={year} id={`year-${year}`} scrollMarginTop={{ base: '28', md: '4' }}>
              <PerformancePanel>
                <Stack gap="2">
                  <Heading
                    as="h2"
                    fontSize="2xl"
                    fontWeight="900"
                    fontVariantNumeric="tabular-nums"
                  >
                    {year}年
                  </Heading>
                  {months.map(({ month, items, records, media, count }) => (
                    <ArchiveMonth
                      key={`${month}:${Boolean(queryString)}`}
                      month={month}
                      remember={!queryString}
                      records={records}
                      count={count}
                      defaultOpen={openAll || recentMonths.has(month)}
                    >
                      {(open) => (
                        <>
                          {items.map(({ id, record, event }) =>
                            record ? (
                              <ArchivePerformance
                                key={id}
                                catalog={catalog}
                                record={record}
                                queryString={queryString}
                                attended={attended.has(id)}
                                attendanceLoading={attendanceLoading}
                                onToggleAttended={onToggleAttended}
                                onOpenPerformance={onOpenPerformance}
                              />
                            ) : open ? (
                              <ArchiveEvent
                                key={id}
                                event={event}
                                attended={attended.has(id)}
                                disabled={attendanceLoading}
                                onToggle={onToggleAttended}
                                onOpen={onOpenPerformance}
                              />
                            ) : null
                          )}
                          {open ? (
                            <MediaGroup events={media} marks={marks} onOpen={onOpenPerformance} />
                          ) : null}
                        </>
                      )}
                    </ArchiveMonth>
                  ))}
                  {missing > 0 && isOpened && loadingYears ? (
                    <Text role="status" py="2" color="fg.muted" fontSize="sm">
                      読み込んでいます
                    </Text>
                  ) : missing > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenYear(Number(year))}
                      alignSelf="start"
                      minH="11"
                    >
                      ほか{missing}件を見る
                    </Button>
                  ) : null}
                </Stack>
              </PerformancePanel>
            </Box>
          );
        })}
      </Stack>
    </Grid>
  );
}

function YearLink({ year, onOpen }: { year: string; onOpen: () => void }) {
  return (
    <styled.button
      type="button"
      onClick={() => {
        onOpen();
        requestAnimationFrame(() =>
          document.getElementById(`year-${year}`)?.scrollIntoView({ block: 'start' })
        );
      }}
      cursor="pointer"
      flexShrink="0"
      borderRadius="md"
      minH="10"
      px="2"
      color="accent.text"
      fontSize="sm"
      fontWeight="semibold"
      textAlign="left"
      _hover={{ bgColor: 'board.tile' }}
    >
      {year}
      <styled.span srOnly>年を開く</styled.span>
    </styled.button>
  );
}

function FoldedYear({ year, count, onOpen }: { year: string; count: string; onOpen: () => void }) {
  return (
    <PerformancePanel>
      <styled.button
        type="button"
        aria-expanded={false}
        onClick={onOpen}
        cursor="pointer"
        display="flex"
        gap="3"
        alignItems="center"
        w="full"
        minH="8"
        textAlign="left"
      >
        <Heading as="h2" fontSize="2xl" fontWeight="900" fontVariantNumeric="tabular-nums">
          {year}年
        </Heading>
        <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {count}
        </Text>
        <Box aria-hidden="true" ml="auto" color="fg.muted">
          <FaChevronDown size={12} />
        </Box>
      </styled.button>
    </PerformancePanel>
  );
}
