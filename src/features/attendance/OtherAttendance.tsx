import { FaArrowRotateRight } from 'react-icons/fa6';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { ArchiveEvent } from '~/features/events/ArchiveEvent';
import { isMedia, type GroupEvent } from '~/features/events/events';
import { useGroupEvents } from '~/features/events/useGroupEvents';
import { PerformancePageHeading, PerformancePanel } from '~/features/performances/components';
import {
  isComing,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import type { PerformanceRecord } from '~/types/performance';
import { toAppUrl } from '~/utils/url';

const asEvent = (item: UpcomingPerformance): GroupEvent => ({
  id: item.id,
  date: item.date,
  endDate: item.endDate,
  kind: item.kind,
  startTime: item.startTime ?? '',
  title: item.title,
  venueName: item.venueName,
  status: item.status ?? 'scheduled'
});

/** Marked dates that have no setlist here: older lives and everything besides the lives. Counted apart from them. */
export function OtherAttendance({
  attended,
  published,
  dates,
  today,
  disabled,
  onToggle
}: {
  attended: ReadonlySet<string>;
  published: PerformanceRecord[];
  dates: UpcomingPerformance[];
  today: string;
  disabled: boolean;
  onToggle: (id: string, attended: boolean) => void;
}) {
  const known = new Set([...published, ...dates].map(({ id }) => id));
  const older = useGroupEvents({ all: [...attended].some((id) => !known.has(id)) });
  const events = [
    ...dates.filter((item) => !item.waiting && !isComing(item, today)).map(asEvent),
    ...older.events.filter((event) => !known.has(event.id))
  ]
    .filter((event) => attended.has(event.id))
    .sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime));
  if (events.length === 0 && !older.loading && !older.failed) return null;
  const lives = events.filter((event) => event.kind === 'live').length;
  const media = events.filter((event) => isMedia(event.kind)).length;
  const counts = [
    { label: 'セトリのないライブ', count: lives, unit: '公演' },
    { label: 'イベント', count: events.length - lives - media, unit: '件' },
    { label: 'テレビ・ラジオなど', count: media, unit: '件' }
  ].filter(({ count }) => count > 0);
  return (
    <PerformancePanel>
      <Stack gap="3">
        <HStack justifyContent="space-between" alignItems="baseline" flexWrap="wrap">
          <PerformancePageHeading title="ほかの記録" level="section" />
          <Link
            href={toAppUrl('/performances#other')}
            color="accent.text"
            fontSize="sm"
            fontWeight="bold"
          >
            イベントを探す
          </Link>
        </HStack>
        <HStack
          rowGap="1"
          columnGap="4"
          fontSize="sm"
          fontVariantNumeric="tabular-nums"
          flexWrap="wrap"
        >
          {counts.map(({ label, count, unit }) => (
            <Text key={label}>
              {label} <strong>{count}</strong>
              {unit}
            </Text>
          ))}
        </HStack>
        {older.loading ? (
          <Text role="status" color="fg.muted" fontSize="sm">
            読み込んでいます
          </Text>
        ) : null}
        {older.failed ? (
          <Button variant="outline" size="sm" onClick={older.retry} alignSelf="start" minH="11">
            <FaArrowRotateRight />
            もう一度読み込む
          </Button>
        ) : null}
        <Box>
          {events.map((event) => (
            <ArchiveEvent
              key={event.id}
              event={event}
              showMonth
              showYear={event.date.slice(0, 4) !== today.slice(0, 4)}
              attended
              disabled={disabled}
              onToggle={onToggle}
            />
          ))}
        </Box>
      </Stack>
    </PerformancePanel>
  );
}
