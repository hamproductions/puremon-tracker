import type { ReactNode } from 'react';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { formatDate } from './format';

export function PerformanceRow({
  date,
  detail,
  title,
  venue,
  href,
  external = false,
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
  badge?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Box
      borderColor="board.border"
      borderTopWidth="1px"
      py="3"
      _first={{ borderTopWidth: '0', pt: '0' }}
      _last={{ pb: '0' }}
    >
      <HStack gap="3" justifyContent="space-between" alignItems="center">
        <Stack flex="1" gap="0.5" minW="0">
          <HStack rowGap="0.5" columnGap="2" fontSize="xs" flexWrap="wrap">
            <Text color="fg.default" fontSize="xs" fontWeight="semibold">
              <time dateTime={date}>{formatDate(date)}</time>
            </Text>
            {detail ? (
              <Text color="fg.muted" fontSize="xs">
                {detail}
              </Text>
            ) : null}
            {badge}
          </HStack>
          {href ? (
            <Link
              href={href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              display="block"
              color="accent.text"
              fontSize="md"
              fontWeight="semibold"
              lineHeight="1.5"
              overflowWrap="anywhere"
            >
              {title}
            </Link>
          ) : (
            <Text fontSize="md" fontWeight="semibold" lineHeight="1.5" overflowWrap="anywhere">
              {title}
            </Text>
          )}
          <Text color="fg.muted" fontSize="sm" overflowWrap="anywhere">
            {venue}
          </Text>
        </Stack>
        {action}
      </HStack>
      {children}
    </Box>
  );
}
