import type { ReactNode } from 'react';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { DateRail } from './DateRail';
import { usePerformanceToday } from './usePerformanceToday';

export function PerformanceRow({
  date,
  detail,
  title,
  venue,
  href,
  external = false,
  onOpen,
  badge,
  action,
  children
}: {
  date: string;
  detail?: string;
  title: string;
  venue: string;
  href?: string;
  external?: boolean;
  onOpen?: () => void;
  badge?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const today = usePerformanceToday();
  return (
    <Box
      borderColor="board.border"
      borderTopWidth="1px"
      py="3"
      _first={{ borderTopWidth: '0', pt: '0' }}
      _last={{ pb: '0' }}
    >
      <Grid gap="3" alignItems="center" gridTemplateColumns="auto minmax(0, 1fr) auto">
        <DateRail date={date} showYear={date.slice(0, 4) !== today.slice(0, 4)} />
        <Stack gap="0.5" minW="0">
          {href ? (
            <Link
              href={href}
              onClick={onOpen}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              display="block"
              color="fg.default"
              fontSize="md"
              fontWeight="bold"
              lineHeight="1.45"
              overflowWrap="anywhere"
              _hover={{ color: 'accent.text', textDecoration: 'underline' }}
            >
              {title}
            </Link>
          ) : (
            <Text fontSize="md" fontWeight="bold" lineHeight="1.45" overflowWrap="anywhere">
              {title}
            </Text>
          )}
          <Text color="fg.muted" fontSize="sm" overflowWrap="anywhere">
            {venue}
          </Text>
          {detail || badge ? (
            <HStack rowGap="0.5" columnGap="2" flexWrap="wrap">
              {detail ? (
                <Text color="fg.muted" fontSize="xs">
                  {detail}
                </Text>
              ) : null}
              {badge}
            </HStack>
          ) : null}
        </Stack>
        {action}
      </Grid>
      {children ? <Box pl={{ base: '0', sm: '60px' }}>{children}</Box> : null}
    </Box>
  );
}
