import { AdminPage } from '~/components/admin/AdminPage';
import { CollectionEditor } from '~/components/admin/CollectionEditor';
import { SubmissionReview } from '~/components/admin/SubmissionReview';
import { Badge } from '~/components/ui/badge';
import { Tabs } from '~/components/ui/tabs';
import { useCatalog } from '~/hooks/useCatalog';
import { useSubmissionQueue } from '~/hooks/useSubmissionQueue';

export default function Page() {
  return (
    <AdminPage title="ブロマイド">
      <BromideAdmin />
    </AdminPage>
  );
}

function BromideAdmin() {
  const catalog = useCatalog();
  const queue = useSubmissionQueue();
  const initialCollectionId = new URLSearchParams(window.location.search).get('collection');

  return (
    <Tabs.Root defaultValue="collections" size="sm">
      <Tabs.List>
        <Tabs.Trigger value="collections" minH="11">
          コレクション
        </Tabs.Trigger>
        <Tabs.Trigger value="review" minH="11">
          投稿承認
          {queue.pending.length > 0 ? (
            <Badge size="sm" variant="solid">
              {queue.pending.length}
            </Badge>
          ) : null}
        </Tabs.Trigger>
        <Tabs.Indicator />
      </Tabs.List>
      <Tabs.Content value="collections">
        <CollectionEditor catalog={catalog} initialCollectionId={initialCollectionId} />
      </Tabs.Content>
      <Tabs.Content value="review">
        <SubmissionReview catalog={catalog} queue={queue} />
      </Tabs.Content>
    </Tabs.Root>
  );
}
