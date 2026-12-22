import { AdminPage } from '~/components/admin/AdminPage';
import { PerformanceAdmin } from '~/features/performances/admin/PerformanceAdmin';

export default function Page() {
  return (
    <AdminPage title="ライブ・セットリスト">
      <PerformanceAdmin />
    </AdminPage>
  );
}
