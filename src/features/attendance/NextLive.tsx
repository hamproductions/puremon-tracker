import { FaArrowUpRightFromSquare } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { EventTag } from '~/features/events/EventTag';
import { isMedia } from '~/features/events/events';
import { formatDate, getPerformanceVenue } from '~/features/performances/format';
import {
  daysUntil,
  setlistPostsUrl,
  untilLabel,
  type UpcomingPerformance
} from '~/features/performances/useUpcomingPerformances';
import { AttendButton } from './AttendButton';
import { upcomingLink } from './UpcomingList';

export function NextLive({
  performance,
  failed,
  today,
  attended,
  disabled,
  onToggle
}: {
  performance?: UpcomingPerformance;
  failed: boolean;
  today: string;
  attended: boolean;
  disabled: boolean;
  onToggle: (id: string, attended: boolean) => void;
}) {
  const days = performance ? daysUntil(performance.date, today) : 0;
  const link = performance ? upcomingLink(performance) : undefined;
  return (
    <Box
      as="section"
      aria-labelledby="next-live"
      display="flex"
      flexDirection="column"
      borderRadius={{ base: '0', md: 'xl' }}
      h={{ md: 'full' }}
      minH={failed ? undefined : { base: '52', md: '60' }}
      mx={{ base: '-4', md: '0' }}
      mt={{ base: '-4', md: '0' }}
      p={{ base: '4', md: '6' }}
      color="board.heroFg"
      bgColor="board.hero"
    >
      <HStack gap="2" mb="2">
        <styled.h2 id="next-live" fontSize="sm" fontWeight="bold">
          次の予定
        </styled.h2>
        {performance ? <EventTag kind={performance.kind} /> : null}
      </HStack>
      {performance ? (
        <Stack flex="1" gap="4" justifyContent="space-between">
          <Grid gap="4" alignItems="end" gridTemplateColumns="auto minmax(0, 1fr)">
            <styled.span
              aria-hidden="true"
              fontSize={{ base: '7xl', md: '8xl' }}
              fontWeight="900"
              fontVariantNumeric="tabular-nums"
              letterSpacing="-0.04em"
              lineHeight="0.8"
            >
              {Number(performance.date.slice(8))}
            </styled.span>
            <Stack gap="0.5">
              <Text color="board.heroMuted" fontSize="sm" fontVariantNumeric="tabular-nums">
                <time dateTime={performance.date}>{formatDate(performance.date)}</time>
                {performance.startTime ? ` 開演 ${performance.startTime}` : ''}
              </Text>
              <Text fontSize="xl" fontWeight="900" lineHeight="1.2">
                {untilLabel(performance, today)}
              </Text>
            </Stack>
          </Grid>
          <Grid gap="3" alignItems="end" gridTemplateColumns="minmax(0, 1fr) auto">
            <Stack gap="1" minW="0">
              {link?.href ? (
                <Link
                  href={link.href}
                  target={link.external ? '_blank' : undefined}
                  rel={link.external ? 'noopener noreferrer' : undefined}
                  display="block"
                  color="board.heroFg"
                  fontSize={{ base: 'lg', md: '2xl' }}
                  fontWeight="bold"
                  lineHeight="1.35"
                  overflowWrap="anywhere"
                  _focusVisible={{ outlineColor: 'board.heroFg' }}
                >
                  {performance.title}
                  {link.external ? (
                    <styled.span display="inline-block" ml="2" verticalAlign="baseline">
                      <FaArrowUpRightFromSquare size={12} aria-label="Eventernoteで開く" />
                    </styled.span>
                  ) : null}
                </Link>
              ) : (
                <Text
                  fontSize={{ base: 'lg', md: '2xl' }}
                  fontWeight="bold"
                  lineHeight="1.35"
                  overflowWrap="anywhere"
                >
                  {performance.title}
                </Text>
              )}
              <Text color="board.heroMuted" fontSize="sm" overflowWrap="anywhere">
                {getPerformanceVenue({}, performance)}
              </Text>
              {days === 0 && performance.kind === 'live' ? (
                <Link
                  href={setlistPostsUrl(performance.date)}
                  target="_blank"
                  rel="noopener noreferrer"
                  display="inline-flex"
                  alignItems="center"
                  alignSelf="start"
                  minH="11"
                  color="board.heroFg"
                  textDecoration="underline"
                  fontSize="sm"
                  fontWeight="bold"
                  _focusVisible={{ outlineColor: 'board.heroFg' }}
                >
                  今日のセトリをXで探す
                </Link>
              ) : null}
            </Stack>
            <AttendButton
              attended={attended}
              upcoming
              watched={isMedia(performance.kind)}
              onHero
              disabled={disabled}
              title={`${performance.date.replaceAll('-', '/')} ${performance.title}`}
              onToggle={(next) => onToggle(performance.id, next)}
            />
          </Grid>
        </Stack>
      ) : (
        <Text role="status" color="board.heroMuted" fontSize="sm">
          {failed ? '予定を読み込めませんでした。再読み込みしてください。' : '読み込み中'}
        </Text>
      )}
    </Box>
  );
}
