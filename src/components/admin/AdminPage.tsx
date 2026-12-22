import type { ReactNode } from 'react';
import { HStack, Stack } from 'styled-system/jsx';
import { AdminGate } from '~/components/admin/AdminGate';
import { Metadata } from '~/components/layout/Metadata';
import { Heading } from '~/components/ui/heading';
import { PerformanceState } from '~/features/performances/components';
import { useAuth } from '~/hooks/useAuth';
import { useMounted } from '~/hooks/useMounted';

export function AdminPage({
  title,
  actions,
  children
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const mounted = useMounted();
  const { isAdmin, isConfigured, loading } = useAuth();
  const pending = !mounted || (isConfigured && loading);
  const allowed = !pending && isAdmin;

  return (
    <Stack gap="4" pt="2">
      <Metadata title={`${title}の管理`} helmet />
      <HStack gap="3" justifyContent="space-between" minH="10" flexWrap="wrap">
        <Heading
          as="h1"
          textStyle="display"
          fontSize={{ base: '2xl', md: '3xl' }}
          lineHeight="1.35"
        >
          {title}の管理
        </Heading>
        {allowed ? actions : null}
      </HStack>
      {pending ? <PerformanceState title="読み込み中" /> : allowed ? children : <AdminGate />}
    </Stack>
  );
}
