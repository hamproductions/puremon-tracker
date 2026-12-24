import { FaArrowLeft } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { LoadingRows } from '~/components/ui/loading-rows';
import { Text } from '~/components/ui/text';
import { CollectionDetail } from '~/components/collection/CollectionDetail';
import { CollectionList } from '~/components/collection/CollectionList';
import { Metadata } from '~/components/layout/Metadata';
import { PerformancePageHeading, PerformanceState } from '~/features/performances/components';
import { useCatalog } from '~/hooks/useCatalog';
import { useMounted } from '~/hooks/useMounted';
import { useOwnership } from '~/hooks/useOwnership';
import { toAppUrl } from '~/utils/url';

export default function Page() {
  const ctx = usePageContext();
  const id = ctx.urlParsed.search['c'];
  const catalog = useCatalog();
  const { ownership, setCount, loading: ownershipLoading, error: ownershipError } = useOwnership();
  const failed = catalog.error || ownershipError;
  const mounted = useMounted();

  if (failed || catalog.loading || ownershipLoading)
    return (
      <Stack gap="4">
        <Metadata title="コレクション" helmet />
        <PerformancePageHeading title="コレクション" />
        {failed ? (
          <PerformanceState
            title="コレクションを読み込めませんでした"
            description="通信を確認して、もう一度お試しください。"
          >
            <Button variant="outline" onClick={() => window.location.reload()} minH="11">
              再読み込み
            </Button>
          </PerformanceState>
        ) : (
          <LoadingRows label="コレクションを読み込んでいます" rows={6} />
        )}
      </Stack>
    );

  if (id) {
    const collection = catalog.collections.find((c) => c.id === id);
    if (!collection) {
      return (
        <>
          <Metadata title="コレクションが見つかりません" helmet />
          <Stack gap="4" alignItems="center" py="16" textAlign="center">
            <Heading as="h1" textStyle="display" fontSize="2xl">
              コレクションが見つかりません
            </Heading>
            <Text color="fg.muted" fontSize="sm">
              削除されたか、URLが間違っています。
            </Text>
            <Link href={toAppUrl('/collections')} _hover={{ textDecoration: 'none' }}>
              <Button variant="outline">
                <FaArrowLeft />
                コレクション一覧へ
              </Button>
            </Link>
          </Stack>
        </>
      );
    }
    return (
      <>
        <Metadata title={collection.title} helmet />
        <CollectionDetail
          key={collection.id}
          catalog={catalog}
          collection={collection}
          ownership={ownership}
          setCount={setCount}
        />
      </>
    );
  }

  return <CollectionList catalog={catalog} ownership={ownership} mounted={mounted} />;
}
