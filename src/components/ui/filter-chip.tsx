import type { ReactNode, Ref } from 'react';
import { styled } from 'styled-system/jsx';

export function FilterChip({
  active,
  count,
  onClick,
  ref,
  children
}: {
  active: boolean;
  count?: number;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <styled.button
      ref={ref}
      type="button"
      aria-pressed={active}
      onClick={onClick}
      cursor="pointer"
      flexShrink="0"
      borderColor={active ? 'accent.default' : 'board.control'}
      borderRadius="full"
      borderWidth="1px"
      minH="11"
      px={{ base: '2.5', md: '3' }}
      color={active ? 'accent.text' : 'fg.muted'}
      fontSize="sm"
      fontWeight={active ? 'semibold' : 'medium'}
      bgColor={active ? 'accent.subtle' : 'bg.default'}
      whiteSpace="nowrap"
      _hover={{ bgColor: active ? 'accent.subtle' : 'board.tile' }}
    >
      {children}
      {count === undefined ? null : (
        <styled.span ml="1.5" fontVariantNumeric="tabular-nums">
          {count}
        </styled.span>
      )}
    </styled.button>
  );
}
