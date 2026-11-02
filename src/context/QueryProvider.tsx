import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { persistPublicPerformanceQueries } from '~/features/performances/publicQueryCache';

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false
          }
        }
      })
  );

  useEffect(() => persistPublicPerformanceQueries(client), [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
