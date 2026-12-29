import { useMemo, useState } from 'react';
import { FaImage } from 'react-icons/fa6';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { LoadingRows } from '~/components/ui/loading-rows';
import { Panel } from '~/components/ui/panel';
import { Text } from '~/components/ui/text';
import { CollectionCard } from '~/components/collection/CollectionCard';
import { CollectionCards } from '~/components/collection/CollectionCards';
import { OshiMissingCardSummary } from '~/components/collection/OshiMissingCardSummary';
import { ExportDialog } from '~/components/mypick/ExportDialog';
import { HomeLive } from '~/features/attendance/HomeLive';
import { PerformanceState } from '~/features/performances/components';
import { useCatalog } from '~/hooks/useCatalog';
import { useMounted } from '~/hooks/useMounted';
import { useOshi } from '~/hooks/useOshi';
import { useOwnership } from '~/hooks/useOwnership';
import { currentMembers } from '~/utils/members';
import { bromideCount, collectionStats, overallStats, percentOf } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';

export default function Page() {
  const catalog = useCatalog();
  const { ownership, loading: ownershipLoading, error: ownershipError } = useOwnership();
  const { isOshi, loading: oshiLoading, error: oshiError } = useOshi();
  const mounted = useMounted();
  const [exportOpen, setExportOpen] = useState(false);

  const homeMembers = currentMembers(catalog.members);
  const oshiMembers = mounted ? homeMembers.filter((member) => isOshi(member.id)) : [];

  const overall = overallStats(catalog, ownership);

  const colStats = useMemo(
    () => catalog.collections.map((c) => ({ c, stats: collectionStats(catalog, c.id, ownership) })),
    [catalog, ownership]
  );
  const almostThere = useMemo(
    () =>
      colStats
        .filter((x) => x.stats.percent > 0 && x.stats.percent < 100)
        .sort((a, b) => b.stats.percent - a.stats.percent || a.stats.missing - b.stats.missing)
        .slice(0, 3),
    [colStats]
  );
  const almostIds = new Set(almostThere.map((x) => x.c.id));
  const recent = colStats.filter((x) => !almostIds.has(x.c.id)).slice(0, 3);

  const memberStats = useMemo(
    () =>
      homeMembers.map((m) => {
        const bs = catalog.bromides.filter((b) => b.memberId === m.id);
        const owned = bs.filter((b) => bromideCount(ownership, b) >= 1).length;
        return {
          member: m,
          owned,
          total: bs.length,
          percent: percentOf(owned, bs.length)
        };
      }),
    [catalog, homeMembers, ownership]
  );

  const ready = mounted && !catalog.loading && !ownershipLoading;
  const failed = catalog.error || ownershipError;

  return (
    <Stack gap={{ base: '2', md: '4' }}>
      <styled.h1 srOnly>ピュアリーモンスターのライブ、セットリスト、ブロマイド</styled.h1>

      <HomeLive>
        <OshiMissingCardSummary
          catalog={catalog}
          ownership={ownership}
          oshiMembers={oshiMembers}
          mounted={mounted}
          loading={catalog.loading || oshiLoading || ownershipLoading}
          error={catalog.error || oshiError || ownershipError}
        />
      </HomeLive>

      {ready && almostThere.length > 0 ? (
        <Stack gap="2" pt="4">
          <Heading as="h2" fontSize="xl" fontWeight="bold">
            コンプに近い順
          </Heading>
          <CollectionCards>
            {almostThere.map(({ c }) => (
              <CollectionCard
                key={c.id}
                catalog={catalog}
                collection={c}
                ownership={ownership}
                mounted={mounted}
              />
            ))}
          </CollectionCards>
        </Stack>
      ) : null}

      <Stack gap="2" pt="4">
        <HStack justifyContent="space-between" alignItems="center">
          <Heading as="h2" fontSize="xl" fontWeight="bold">
            コレクション
          </Heading>
          <Link
            href={toAppUrl('/collections')}
            display="inline-flex"
            alignItems="center"
            minH="11"
            color="accent.text"
            fontSize="sm"
            fontWeight="bold"
          >
            すべて見る
          </Link>
        </HStack>
        {failed ? (
          <PerformanceState
            title="コレクションを読み込めませんでした"
            description="通信を確認して、もう一度お試しください。"
          />
        ) : catalog.loading ? (
          <LoadingRows label="コレクションを読み込んでいます" rows={3} />
        ) : (
          <CollectionCards>
            {recent.map(({ c }) => (
              <CollectionCard
                key={c.id}
                catalog={catalog}
                collection={c}
                ownership={ownership}
                mounted={mounted}
              />
            ))}
          </CollectionCards>
        )}
      </Stack>

      {failed ? null : (
        <Panel display="flex" gap="3" flexDirection="column">
          <HStack justifyContent="space-between" alignItems="baseline">
            <Heading as="h2" fontSize="xl" fontWeight="bold">
              メンバー別の所持
            </Heading>
            {ready ? (
              <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
                全体 {overall.owned}/{overall.total}枚 {overall.percent}%
              </Text>
            ) : null}
          </HStack>
          <Stack gap="2">
            {memberStats.map(({ member, owned, total, percent }) => {
              const oshi = mounted && isOshi(member.id);
              return (
                <HStack key={member.id} gap="3">
                  <HStack gap="2" flexShrink="0" w="28">
                    <Box
                      style={{ backgroundColor: member.color }}
                      flexShrink="0"
                      borderRadius="full"
                      w="2.5"
                      h="2.5"
                    />
                    <Text fontSize="sm" fontWeight={oshi ? 'bold' : 'medium'} truncate>
                      {member.name}
                    </Text>
                  </HStack>
                  <Box
                    position="relative"
                    flex="1"
                    borderRadius="full"
                    h="2"
                    bgColor="bg.muted"
                    overflow="hidden"
                  >
                    <Box
                      style={{ width: `${ready ? percent : 0}%`, backgroundColor: member.color }}
                      inset="0"
                      position="absolute"
                      borderRadius="full"
                    />
                  </Box>
                  <Text
                    minW="20"
                    color="fg.muted"
                    fontSize="xs"
                    fontVariantNumeric="tabular-nums"
                    textAlign="right"
                  >
                    {ready ? `${owned}/${total} ${percent}%` : ''}
                  </Text>
                </HStack>
              );
            })}
          </Stack>
          {ready && overall.owned > 0 ? (
            <Button
              variant="outline"
              onClick={() => setExportOpen(true)}
              alignSelf="start"
              minH="11"
            >
              <FaImage aria-hidden />
              進捗を画像で保存
            </Button>
          ) : null}
        </Panel>
      )}

      {mounted ? (
        <ExportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          catalog={catalog}
          ownership={ownership}
        />
      ) : null}
    </Stack>
  );
}
