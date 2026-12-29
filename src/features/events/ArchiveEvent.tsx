import { useState } from 'react';
import { FaChevronDown } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { AttendButton } from '~/features/attendance/AttendButton';
import { DateRail } from '~/features/performances/DateRail';
import { getPerformanceVenue } from '~/features/performances/format';
import { performancePath } from '~/features/performances/urls';
import { toAppUrl } from '~/utils/url';
import { EventTag } from './EventTag';
import { isMedia, type GroupEvent } from './events';

export interface EventMarks {
  attended: ReadonlySet<string>;
  disabled: boolean;
  onToggle: (id: string, attended: boolean) => void;
}

export const eventPath = (event: Pick<GroupEvent, 'id' | 'date' | 'title'>) =>
  toAppUrl(performancePath({ id: event.id, label: '' }, event));

export function eventMarkTitle(event: Pick<GroupEvent, 'date' | 'title'>) {
  return `${event.date.replaceAll('-', '/')} ${event.title}`;
}

/** A date without a setlist, in the same shape as the lives around it. */
export function ArchiveEvent({
  event,
  attended,
  disabled,
  showMonth = false,
  showYear = false,
  onToggle,
  onOpen
}: {
  event: GroupEvent;
  attended: boolean;
  disabled: boolean;
  showMonth?: boolean;
  showYear?: boolean;
  onToggle: EventMarks['onToggle'];
  onOpen?: () => void;
}) {
  const media = isMedia(event.kind);
  return (
    <Box as="article" position="relative" borderColor="board.border" borderTopWidth="1px">
      <Grid
        gap={{ base: '3', md: '4' }}
        alignItems="center"
        gridTemplateColumns={{
          base: 'auto minmax(0, 1fr)',
          md: 'auto minmax(0, 1fr) minmax(0, 0.7fr)'
        }}
        py="3"
        pr="16"
      >
        <DateRail date={event.date} showMonth={showMonth} showYear={showYear} />
        <Stack gap="0.5" alignItems="start" minW="0">
          <Link
            href={eventPath(event)}
            onClick={onOpen}
            display="block"
            color="fg.default"
            fontSize="md"
            fontWeight="bold"
            lineHeight="1.45"
            overflowWrap="anywhere"
            _hover={{ color: 'accent.text', textDecoration: 'underline' }}
          >
            {event.title}
          </Link>
          <HStack
            rowGap="1"
            columnGap="2"
            color="fg.muted"
            fontSize="xs"
            fontVariantNumeric="tabular-nums"
            flexWrap="wrap"
          >
            <EventTag kind={event.kind} status={event.status} />
            {event.startTime ? (
              <span>
                {media ? '' : '開演 '}
                {event.startTime}
              </span>
            ) : null}
            {event.kind === 'live' ? <span>セトリ未掲載</span> : null}
          </HStack>
        </Stack>
        <Text
          gridColumn={{ base: '2', md: '3' }}
          minW="0"
          mt={{ base: '-2', md: '0' }}
          color="fg.muted"
          fontSize="sm"
          overflowWrap="anywhere"
        >
          {getPerformanceVenue({}, event)}
        </Text>
      </Grid>
      <Box position="absolute" top="3" right="0">
        <AttendButton
          compact
          attended={attended}
          watched={media}
          disabled={disabled}
          title={eventMarkTitle(event)}
          onToggle={(next) => onToggle(event.id, next)}
        />
      </Box>
    </Box>
  );
}

/** Radio and television of a month in one line, so that the dates somebody can go to stay in sight. */
export function MediaGroup({
  events,
  marks,
  onOpen
}: {
  events: GroupEvent[];
  marks: EventMarks;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;
  return (
    <styled.details
      open={open}
      onToggle={(event) => {
        event.stopPropagation();
        setOpen(event.currentTarget.open);
      }}
      borderColor="board.border"
      borderTopWidth="1px"
    >
      <styled.summary
        cursor="pointer"
        display="flex"
        gap="2"
        alignItems="center"
        minH="11"
        color="fg.muted"
        fontSize="sm"
        listStyle="none"
      >
        テレビ・ラジオなど {events.length}件
        <Box
          aria-hidden="true"
          transform={open ? 'rotate(180deg)' : undefined}
          transition="transform 0.15s"
          _motionReduce={{ transition: 'none' }}
        >
          <FaChevronDown size={9} />
        </Box>
      </styled.summary>
      {open
        ? events.map((event) => (
            <ArchiveEvent
              key={event.id}
              event={event}
              attended={marks.attended.has(event.id)}
              disabled={marks.disabled}
              onToggle={marks.onToggle}
              onOpen={onOpen}
            />
          ))
        : null}
    </styled.details>
  );
}
