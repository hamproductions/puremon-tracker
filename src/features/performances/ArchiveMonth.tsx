import { useLayoutEffect, useState, type ReactNode } from 'react';
import { FaChevronDown } from 'react-icons/fa6';
import { Box, styled } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import type { PerformanceEvent, PerformanceRecord } from '~/types/performance';

export interface ArchiveRecord {
  performance: PerformanceRecord;
  event: PerformanceEvent;
}

const MONTHS_KEY = 'performance-archive-months';

function readMonthChoices(): Record<string, boolean> {
  try {
    return JSON.parse(sessionStorage.getItem(MONTHS_KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

function rememberMonth(month: string, open: boolean) {
  sessionStorage.setItem(MONTHS_KEY, JSON.stringify({ ...readMonthChoices(), [month]: open }));
}

export function ArchiveMonth({
  month,
  records,
  count,
  defaultOpen,
  remember,
  children
}: {
  month: string;
  records: ArchiveRecord[];
  count: string;
  defaultOpen: boolean;
  remember: boolean;
  children: (open: boolean) => ReactNode;
}) {
  const id = `archive-${month}`;
  const [choice, setChoice] = useState<boolean>();
  const open = choice ?? defaultOpen;

  useLayoutEffect(() => {
    const revealTarget = () => {
      const target = window.location.hash.slice(1);
      const linked =
        target === id ||
        records.some(
          ({ performance }) =>
            target === `performance-${performance.id}` ||
            performance.entries.some((entry) => target === `entry-${entry.id}`)
        );
      if (linked) {
        setChoice(true);
        if (remember) rememberMonth(month, true);
      }
      return linked;
    };
    if (!revealTarget() && remember) setChoice(readMonthChoices()[month]);
    window.addEventListener('hashchange', revealTarget);
    return () => window.removeEventListener('hashchange', revealTarget);
  }, [id, month, records, remember]);

  return (
    <styled.details
      id={id}
      open={open}
      onToggle={(event) => {
        if (event.target !== event.currentTarget || event.currentTarget.open === open) return;
        const next = event.currentTarget.open;
        setChoice(next);
        if (remember) rememberMonth(month, next);
      }}
      borderColor="board.border"
      borderTopWidth="1px"
      scrollMarginTop={{ base: '12', md: '4' }}
    >
      <styled.summary
        cursor="pointer"
        display="flex"
        gap="3"
        alignItems="center"
        minH="12"
        listStyle="none"
      >
        <Heading as="h3" fontSize="lg" fontWeight="bold">
          {Number(month.slice(5))}月
        </Heading>
        <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {count}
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
      {children(open)}
    </styled.details>
  );
}
