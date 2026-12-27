import { Box } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { PerformanceTag } from '~/features/performances/components';
import { sourceUrlIsHttp } from '~/features/performances/format';
import { PerformanceRow } from '~/features/performances/PerformanceRow';
import {
  daysUntil,
  setlistPostsUrl,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import { AttendButton } from './AttendButton';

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
    const days = daysUntil(item.date, today);
    const url = item.eventernoteUrl;
    return (
      <PerformanceRow
        key={item.id}
        date={item.date}
        detail={item.startTime ? `開演 ${item.startTime}` : undefined}
        title={item.title}
        venue={item.venueName}
        href={url && sourceUrlIsHttp(url) ? url : undefined}
        external
        badge={
          <PerformanceTag kind={days === 0 ? 'eventBirthday' : 'neutral'}>
            {days > 0 ? `あと${days}日` : days === 0 ? '今日' : 'セトリ未掲載'}
          </PerformanceTag>
        }
        action={
          <AttendButton
            compact
            attended={attended.has(item.id)}
            upcoming={days >= 0}
            disabled={disabled}
            title={`${item.date.replaceAll('-', '/')} ${item.title}`}
            onToggle={(next) => onToggle(item.id, next)}
          />
        }
      >
        {days < 0 ? (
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
