import type { PerformanceEvent, PerformanceRecord } from '~/types/performance';
import { getPerformanceTimeLabel } from '~/features/performances/format';
import { FaCheck, FaPlus } from 'react-icons/fa6';
import { styled } from 'styled-system/jsx';

export function attendTitle(performance: PerformanceRecord, event: PerformanceEvent) {
  return [
    event.date.replaceAll('-', '/'),
    event.title,
    performance.label,
    getPerformanceTimeLabel(performance, event)
  ]
    .filter(Boolean)
    .join(' ');
}

export function AttendButton({
  attended,
  upcoming = false,
  disabled = false,
  title,
  onToggle
}: {
  attended: boolean;
  upcoming?: boolean;
  disabled?: boolean;
  title: string;
  onToggle: (attended: boolean) => void;
}) {
  const label = upcoming ? '行く' : '行った';
  return (
    <styled.button
      type="button"
      disabled={disabled}
      aria-pressed={attended}
      aria-label={`${label}: ${title}`}
      onClick={() => onToggle(!attended)}
      cursor="pointer"
      display="inline-flex"
      gap="1.5"
      flexShrink="0"
      justifyContent="center"
      alignItems="center"
      borderColor={attended ? 'accent.default' : 'border.default'}
      borderRadius="full"
      borderWidth="1px"
      minW="20"
      minH="10"
      px="3"
      color={attended ? 'accent.fg' : 'fg.default'}
      fontSize="sm"
      fontWeight="semibold"
      bgColor={attended ? 'accent.default' : 'bg.default'}
      transition="colors"
      whiteSpace="nowrap"
      _disabled={{ cursor: 'progress' }}
      _hover={{ bgColor: attended ? 'accent.emphasized' : 'board.tile' }}
    >
      {attended ? <FaCheck size={11} aria-hidden /> : <FaPlus size={11} aria-hidden />}
      {label}
    </styled.button>
  );
}
