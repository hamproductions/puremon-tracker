import type { ReactNode } from 'react';
import { Grid } from 'styled-system/jsx';

export function CollectionCards({ children }: { children: ReactNode }) {
  return (
    <Grid
      gap={{ base: '0', md: '3' }}
      alignItems="stretch"
      mx={{ base: '-4', md: '0' }}
      columns={{ base: 1, md: 2, lg: 3 }}
    >
      {children}
    </Grid>
  );
}
