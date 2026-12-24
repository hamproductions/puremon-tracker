import type { ComponentProps } from 'react';
import { Box } from 'styled-system/jsx';

export function Panel(props: ComponentProps<typeof Box>) {
  return (
    <Box
      borderRadius={{ base: '0', md: 'xl' }}
      mx={{ base: '-4', md: '0' }}
      p={{ base: '4', md: '5' }}
      bgColor="board.panelSolid"
      {...props}
    />
  );
}
