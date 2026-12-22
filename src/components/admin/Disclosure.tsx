import type { ReactNode } from 'react';
import { FaChevronRight } from 'react-icons/fa6';
import { Box, styled } from 'styled-system/jsx';

export function Disclosure({
  title,
  open,
  children
}: {
  title: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <styled.details open={open} borderColor="board.border" borderTopWidth="1px" minW="0">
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
