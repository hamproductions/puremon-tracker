import type { PerformanceEvent, PerformanceRecord } from '~/types/performance';
import { getPerformanceTimeLabel } from '~/features/performances/format';
import { FaCheck, FaPlus } from 'react-icons/fa6';
import { cva } from 'styled-system/css';

const attendButton = cva({
  base: {
    cursor: 'pointer',
    display: 'inline-flex',
    flexShrink: '0',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 'lg',
    borderWidth: '1px',
    minH: '11',
    fontWeight: 'bold',
    lineHeight: '1',
    transition: 'colors',
    whiteSpace: 'nowrap',
    _disabled: { cursor: 'progress' }
  },
  variants: {
    size: {
      compact: { gap: '1', flexDirection: 'column', minW: '12', px: '1', fontSize: 'xs' },
      full: { gap: '1.5', minW: '24', px: '4', fontSize: 'sm' }
    },
    tone: {
      off: {
        borderColor: 'board.control',
        color: 'fg.default',
        bgColor: 'board.panelSolid',
        _hover: { borderColor: 'accent.default', bgColor: 'accent.subtle' }
      },
      on: {
        borderColor: 'accent.default',
        color: 'accent.fg',
        bgColor: 'accent.default',
        _hover: { bgColor: 'accent.emphasized' }
      },
      heroOff: {
        borderColor: 'board.heroFg',
        color: 'board.heroFg',
        bgColor: 'transparent',
        _focusVisible: { outlineColor: 'board.heroFg' },
        _hover: { color: 'board.hero', bgColor: 'board.heroFg' }
      },
      heroOn: {
        borderColor: 'board.heroFg',
        color: 'board.hero',
        bgColor: 'board.heroFg',
        _focusVisible: { outlineColor: 'board.heroFg' },
        _hover: { bgColor: 'board.heroMuted' }
      }
    }
  }
});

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
  watched = false,
  disabled = false,
  compact = false,
  onHero = false,
  title,
  onToggle
}: {
  attended: boolean;
  upcoming?: boolean;
  /** Radio and television: nobody goes there. */
  watched?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onHero?: boolean;
  title: string;
  onToggle: (attended: boolean) => void;
}) {
  const label = watched ? 'チェック' : upcoming ? '行く' : '行った';
  const tone = onHero ? (attended ? 'heroOn' : 'heroOff') : attended ? 'on' : 'off';
  const Icon = attended ? FaCheck : FaPlus;
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={attended}
      aria-label={`${label}: ${title}`}
      onClick={() => onToggle(!attended)}
      className={attendButton({ size: compact ? 'compact' : 'full', tone })}
    >
      <Icon size={11} aria-hidden />
      {label}
    </button>
  );
}
