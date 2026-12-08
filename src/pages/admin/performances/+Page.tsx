import { useAuth } from '~/hooks/useAuth';
import { useMounted } from '~/hooks/useMounted';
import { AdminGate } from '~/components/admin/AdminGate';
import { Metadata } from '~/components/layout/Metadata';
import { Stack } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { PerformanceState } from '~/features/performances/components';
import { PerformanceAdmin } from '~/features/performances/admin/PerformanceAdmin';

export default function Page() {
  const mounted = useMounted();
  const { isAdmin, isConfigured, loading } = useAuth();
  const header = (
    <Heading as="h1" textStyle="display" fontSize={{ base: '2xl', md: '3xl' }} lineHeight="1.1">
      公演管理
    </Heading>
  );

  if (!mounted || (isConfigured && loading)) {
    return (
      <Stack gap="6" pt="2">
        <Metadata title="公演データ管理" helmet />
        {header}
        <PerformanceState title="読み込み中" />
      </Stack>
    );
  }

  if (!isConfigured || !isAdmin) {
    return (
      <Stack gap="6" pt="2">
        <Metadata title="公演データ管理" helmet />
        {header}
        <AdminGate />
      </Stack>
    );
  }

  return (
    <Stack gap="3" pt="2">
      <Metadata title="公演データ管理" description="公演・セットリストの編集と公開。" helmet />
      {header}
      <PerformanceAdmin />
    </Stack>
  );
}
