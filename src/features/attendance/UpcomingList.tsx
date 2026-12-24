import { Box } from 'styled-system/jsx';
import { PerformanceTag } from '~/features/performances/components';
import { sourceUrlIsHttp } from '~/features/performances/format';
import { PerformanceRow } from '~/features/performances/PerformanceRow';
import {
  daysUntil,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import { AttendButton } from './AttendButton';

export function UpcomingList({
  performances,
  attended,
  today,
  disabled,
  onToggle
}: {
  performances: UpcomingPerformance[];
  attended: ReadonlySet<string>;
  today: string;
  disabled: boolean;
  onToggle: (id: string, attended: boolean) => void;
}) {
  return (
    <Box>
      {performances.map((item) => {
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
          />
        );
      })}
    </Box>
  );
}
