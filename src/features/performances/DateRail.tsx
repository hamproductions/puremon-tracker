import { Box, styled } from 'styled-system/jsx';
import { formatDate } from './format';

function parts(date: string) {
  const weekday = new Intl.DateTimeFormat('ja-JP', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  );
  return {
    year: date.slice(0, 4),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8)),
    weekday
  };
}

export function DateRail({
  date,
  showMonth = true,
  showYear = false
}: {
  date: string;
  showMonth?: boolean;
  showYear?: boolean;
}) {
  const { year, month, day, weekday } = parts(date);
  return (
    <styled.time
      dateTime={date}
      display="flex"
      flexDirection="column"
      flexShrink="0"
      alignItems="center"
      w="12"
      fontVariantNumeric="tabular-nums"
      textAlign="center"
    >
      <styled.span srOnly>{formatDate(date)}</styled.span>
      {showYear ? (
        <Box aria-hidden="true" color="fg.muted" fontSize="xs" lineHeight="1.3">
          {year}
        </Box>
      ) : null}
      <Box aria-hidden="true" color="fg.default" fontSize="2xl" fontWeight="900" lineHeight="1">
        {day}
      </Box>
      <Box
        aria-hidden="true"
        mt="1"
        color="fg.muted"
        fontSize="xs"
        fontWeight="medium"
        lineHeight="1.2"
        whiteSpace="nowrap"
      >
        {showMonth ? `${month}月 ` : ''}
        {weekday}
      </Box>
    </styled.time>
  );
}
