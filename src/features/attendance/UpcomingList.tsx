import { Box } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { EventTag } from '~/features/events/EventTag';
import { isMedia } from '~/features/events/events';
import { PerformanceTag } from '~/features/performances/components';
import { getPerformanceVenue, sourceUrlIsHttp } from '~/features/performances/format';
import { PerformanceRow } from '~/features/performances/PerformanceRow';
import { performancePath } from '~/features/performances/urls';
import {
  isComing,
  setlistPostsUrl,
  untilLabel,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import { toAppUrl } from '~/utils/url';
import { AttendButton } from './AttendButton';

/** The page of the date, or Eventernote as long as it has none. */
export function upcomingLink(item: UpcomingPerformance) {
  if (item.page)
    return { href: toAppUrl(performancePath({ id: item.id, label: '' }, item)), external: false };
  const url = item.eventernoteUrl;
  return { href: url && sourceUrlIsHttp(url) ? url : undefined, external: true };
}

interface UpcomingRowsProps {
  performances: UpcomingPerformance[];
  attended: ReadonlySet<string>;
  today: string;
  disabled: boolean;
  onToggle: (id: string, attended: boolean) => void;
}

export function UpcomingRows({
  performances,
  attended,
  today,
  disabled,
  onToggle
}: UpcomingRowsProps) {
  return performances.map((item) => {
    const coming = isComing(item, today);
    const awaiting = !coming && item.waiting;
    const { href, external } = upcomingLink(item);
    const off = Boolean(item.status);
    return (
      <PerformanceRow
        key={item.id}
        date={item.date}
        detail={item.startTime ? `開演 ${item.startTime}` : undefined}
        title={item.title}
        venue={getPerformanceVenue({}, item)}
        href={href}
        external={external}
        badge={
          <>
            <EventTag kind={item.kind} status={item.status} />
            {coming && !off ? (
              <PerformanceTag kind={item.date === today ? 'eventBirthday' : 'neutral'}>
                {untilLabel(item, today)}
              </PerformanceTag>
            ) : null}
            {awaiting ? <PerformanceTag>セトリ未掲載</PerformanceTag> : null}
          </>
        }
        action={
          <AttendButton
            compact
            attended={attended.has(item.id)}
            upcoming={coming}
            watched={isMedia(item.kind)}
            disabled={disabled}
            title={`${item.date.replaceAll('-', '/')} ${item.title}`}
            onToggle={(next) => onToggle(item.id, next)}
          />
        }
      >
        {awaiting ? (
          <Link
            href={setlistPostsUrl(item.date)}
            target="_blank"
            rel="noopener noreferrer"
            display="inline-flex"
            alignItems="center"
            minH="11"
            ml={{ base: '60px', sm: '0' }}
            color="accent.text"
            fontSize="sm"
            fontWeight="bold"
          >
            セトリをXで探す
          </Link>
        ) : null}
      </PerformanceRow>
    );
  });
}

export function UpcomingList(props: UpcomingRowsProps) {
  return (
    <Box>
      <UpcomingRows {...props} />
    </Box>
  );
}
