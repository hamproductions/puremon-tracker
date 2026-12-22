import type { ReactNode } from 'react';
import { FaChevronRight } from 'react-icons/fa6';
import { Box, styled } from 'styled-system/jsx';

export function Disclosure({
  title,
  open,
  divider = true,
  onToggle,
  children
}: {
  title: ReactNode;
  open?: boolean;
  divider?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <styled.details
      open={open}
      onToggle={(event) => onToggle?.(event.currentTarget.open)}
      borderColor="board.border"
      borderTopWidth={divider ? '1px' : '0'}
      minW="0"
    >
      <styled.summary
        cursor="pointer"
        display="flex"
        gap="2"
        alignItems="center"
        minH="11"
        color="fg.default"
        fontSize="sm"
        fontWeight="semibold"
        listStyle="none"
        _hover={{ color: 'accent.text' }}
        css={{
          '&::-webkit-details-marker': { display: 'none' },
          '[open] > &': { '& > svg': { transform: 'rotate(90deg)' } }
        }}
      >
        <FaChevronRight size={11} aria-hidden="true" />
        {title}
      </styled.summary>
      <Box pt="1" pb="3">
        {children}
      </Box>
    </styled.details>
  );
}
