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
        <PerformanceState
          title="管理者を確認しています"
          description="ログイン状態と権限を確認しています。"
        />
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
      <Metadata
        title="公演データ管理"
        description="管理者向けの公演・セットリスト修正、差分確認、公開と復元。"
        helmet
      />
      {header}
      <PerformanceAdmin />
    </Stack>
  );
}
