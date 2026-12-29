import { useState } from 'react';
import { FaChevronDown } from 'react-icons/fa6';
import { Box, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import { AttendButton } from '~/features/attendance/AttendButton';
import { PerformancePanel, PerformanceTag } from '~/features/performances/components';
import { getPerformanceVenue } from '~/features/performances/format';
import { PerformanceRow } from '~/features/performances/PerformanceRow';
import { untilLabel } from '~/features/performances/useUpcomingPerformances';
import { ArchiveEvent, eventMarkTitle, eventPath, type EventMarks } from './ArchiveEvent';
import { EventTag } from './EventTag';
import { isMedia, type GroupEvent, type OlderYear } from './events';

/** What is still to come, the next date first. */
export function ComingEvents({
  events,
  today,
  marks,
  onOpen
}: {
  events: GroupEvent[];
  today: string;
  marks: EventMarks;
  onOpen: () => void;
}) {
  if (events.length === 0) return null;
  return (
    <PerformancePanel>
      <Stack gap="3">
        <Heading as="h2" fontSize="xl" fontWeight="bold">
          これから
        </Heading>
        <Box>
          {events.map((event) => {
            const isOn = event.status === 'scheduled';
            return (
              <PerformanceRow
                key={event.id}
                date={event.date}
                detail={event.startTime ? `開演 ${event.startTime}` : undefined}
                title={event.title}
                venue={getPerformanceVenue({}, event)}
                href={eventPath(event)}
                onOpen={onOpen}
                badge={
                  <>
                    <EventTag kind={event.kind} status={event.status} />
                    {isOn ? (
                      <PerformanceTag kind={event.date === today ? 'eventBirthday' : 'neutral'}>
                        {untilLabel(event, today)}
                      </PerformanceTag>
                    ) : null}
                  </>
                }
                action={
                  <AttendButton
                    compact
                    upcoming
                    watched={isMedia(event.kind)}
                    attended={marks.attended.has(event.id)}
                    disabled={marks.disabled}
                    title={eventMarkTitle(event)}
                    onToggle={(next) => marks.onToggle(event.id, next)}
                  />
                }
              />
            );
          })}
        </Box>
      </Stack>
    </PerformancePanel>
  );
}

const MEDIA_STEP = 30;

function groupByYear(events: GroupEvent[]) {
  const years = new Map<string, GroupEvent[]>();
  for (const event of events) {
    const year = event.date.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), event]);
  }
  return [...years.entries()];
}

/** Everything besides the lives: first what somebody can go to, below it radio and television. */
export function OtherEvents({
  events,
  olderYears,
  isLoaded,
  loading,
  marks,
  onOpenYear,
  onOpen
}: {
  events: GroupEvent[];
  olderYears: OlderYear[];
  isLoaded: (year: number) => boolean;
  loading: boolean;
  marks: EventMarks;
  onOpenYear: (year: number) => void;
  onOpen: () => void;
}) {
  const years = groupByYear(events.filter((event) => !isMedia(event.kind)));
  const media = new Map(groupByYear(events.filter((event) => isMedia(event.kind))));
  const pending = new Map(
    olderYears
      .filter((item) => item.media > 0 && !isLoaded(item.year))
      .map((item) => [String(item.year), item.media])
  );
  const mediaYears = [...new Set([...media.keys(), ...pending.keys()])].sort().reverse();
  return (
    <Stack gap="3">
      {years.map(([year, list]) => (
        <PerformancePanel key={year}>
          <Stack gap="2">
            <Heading as="h2" fontSize="2xl" fontWeight="900" fontVariantNumeric="tabular-nums">
              {year}年
            </Heading>
            <Box>
              {list.map((event) => (
                <ArchiveEvent
                  key={event.id}
                  event={event}
                  showMonth
                  attended={marks.attended.has(event.id)}
                  disabled={marks.disabled}
                  onToggle={marks.onToggle}
                  onOpen={onOpen}
                />
              ))}
            </Box>
          </Stack>
        </PerformancePanel>
      ))}
      {mediaYears.length > 0 ? (
        <PerformancePanel>
          <Heading as="h2" fontSize="xl" fontWeight="bold">
            テレビ・ラジオなど
          </Heading>
          <Box pt="2">
            {mediaYears.map((year) => (
              <MediaYear
                key={year}
                year={year}
                events={media.get(year) ?? []}
                missing={pending.get(year) ?? 0}
                loading={loading}
                marks={marks}
                onLoad={() => onOpenYear(Number(year))}
                onOpen={onOpen}
              />
            ))}
          </Box>
        </PerformancePanel>
      ) : null}
    </Stack>
  );
}

function MediaYear({
  year,
  events,
  missing,
  loading,
  marks,
  onLoad,
  onOpen
}: {
  year: string;
  events: GroupEvent[];
  missing: number;
  loading: boolean;
  marks: EventMarks;
  onLoad: () => void;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(MEDIA_STEP);
  return (
    <styled.details
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        if (next && missing > 0) onLoad();
      }}
      borderColor="board.border"
      borderTopWidth="1px"
    >
      <styled.summary
        cursor="pointer"
        display="flex"
        gap="3"
        alignItems="center"
        minH="12"
        listStyle="none"
      >
        <Heading as="h3" fontSize="lg" fontWeight="bold" fontVariantNumeric="tabular-nums">
          {year}年
        </Heading>
        <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {events.length + missing}件
        </Text>
        <Box
          aria-hidden="true"
          transform={open ? 'rotate(180deg)' : undefined}
          ml="auto"
          color="fg.muted"
          transition="transform 0.15s"
          _motionReduce={{ transition: 'none' }}
        >
          <FaChevronDown size={12} />
        </Box>
      </styled.summary>
      {open && missing > 0 && loading ? (
        <Text role="status" py="2" color="fg.muted" fontSize="sm">
          読み込んでいます
        </Text>
      ) : null}
      {open && missing > 0 && !loading ? (
        <Button type="button" variant="outline" size="sm" onClick={onLoad} minH="11" mb="3">
          もう一度読み込む
        </Button>
      ) : null}
      {open
        ? events
            .slice(0, limit)
            .map((event) => (
              <ArchiveEvent
                key={event.id}
                event={event}
                showMonth
                attended={marks.attended.has(event.id)}
                disabled={marks.disabled}
                onToggle={marks.onToggle}
                onOpen={onOpen}
              />
            ))
        : null}
      {open && events.length > limit ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setLimit((current) => current + MEDIA_STEP)}
          minH="11"
          mb="3"
        >
          もっと見る
        </Button>
      ) : null}
    </styled.details>
  );
}
