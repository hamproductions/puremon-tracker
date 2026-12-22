import { useMemo, useState } from 'react';
import { FaImage } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { CollectionCard } from '~/components/collection/CollectionCard';
import { OshiMissingCardSummary } from '~/components/collection/OshiMissingCardSummary';
import { ExportDialog } from '~/components/mypick/ExportDialog';
import { HomeLive } from '~/features/attendance/HomeLive';
import { PerformancePageHeading } from '~/features/performances/components';
import { useCatalog } from '~/hooks/useCatalog';
import { useMounted } from '~/hooks/useMounted';
import { useOshi } from '~/hooks/useOshi';
import { useOwnership } from '~/hooks/useOwnership';
import { currentMembers } from '~/utils/members';
import { collectionStats, overallStats } from '~/utils/stats';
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
        const owned = bs.filter((b) => (ownership[b.id] ?? 0) >= 1).length;
        return {
          member: m,
          owned,
          total: bs.length,
          percent: bs.length ? Math.round((owned / bs.length) * 100) : 0
        };
      }),
    [catalog, homeMembers, ownership]
  );

  return (
    <Stack gap="4">
      <PerformancePageHeading
        title="ピュアリーモンスター"
        description="セットリスト、参戦記録、ブロマイドの所持・不足・ダブり。ログインすると端末間で同期します。"
      />

      <HomeLive />

      <OshiMissingCardSummary
        catalog={catalog}
        ownership={ownership}
        oshiMembers={oshiMembers}
        mounted={mounted}
        loading={catalog.loading || oshiLoading || ownershipLoading}
        error={catalog.error || oshiError || ownershipError}
      />

      {mounted && almostThere.length > 0 ? (
        <Stack gap="2.5">
          <HStack gap="2" alignItems="baseline">
            <Heading as="h2" fontSize="lg">
              コンプに近い順
            </Heading>
          </HStack>
          <Grid gap="3" alignItems="start" columns={{ base: 1, sm: 2, lg: 3 }}>
            {almostThere.map(({ c }) => (
              <CollectionCard
                key={c.id}
                catalog={catalog}
                collection={c}
                ownership={ownership}
                mounted={mounted}
              />
            ))}
          </Grid>
        </Stack>
      ) : null}

      <Stack
        gap="2.5"
        borderColor="board.border"
        borderRadius="2xl"
        borderWidth="1px"
        p="4"
        bgColor="board.panelSolid"
      >
        <HStack justifyContent="space-between" alignItems="baseline">
          <Heading as="h2" fontSize="lg">
            メンバー別
          </Heading>
          <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
            全体{' '}
            {mounted
              ? `${overall.owned}/${overall.total}・${overall.percent}%`
              : `全${overall.total}`}
          </Text>
        </HStack>
        <Stack gap="2">
          {memberStats.map(({ member, owned, total, percent }) => {
            const oshi = mounted && isOshi(member.id);
            return (
              <HStack key={member.id} gap="3">
                <HStack gap="1.5" flexShrink="0" w="24" minW="24">
                  <Box
                    style={{ backgroundColor: member.color }}
                    flexShrink="0"
                    borderRadius="full"
                    w="2.5"
                    h="2.5"
                  />
                  <Text fontSize="xs" fontWeight={oshi ? 'bold' : 'medium'} truncate>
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
                    style={{ width: `${mounted ? percent : 0}%`, backgroundColor: member.color }}
                    inset="0"
                    position="absolute"
                    borderRadius="full"
                  />
                </Box>
                <Text
                  minW="16"
                  color="fg.muted"
                  fontSize="xs"
                  fontVariantNumeric="tabular-nums"
                  textAlign="right"
                >
                  {mounted ? `${owned}/${total}・${percent}%` : `${total}`}
                </Text>
              </HStack>
            );
          })}
        </Stack>
      </Stack>

      <Stack gap="2.5">
        <HStack justifyContent="space-between" alignItems="baseline">
          <Heading as="h2" fontSize="lg">
            コレクション
          </Heading>
          <Link href={toAppUrl('/collections')} color="accent.text" fontSize="sm" fontWeight="bold">
            すべて見る →
          </Link>
        </HStack>
        <Grid gap="3" alignItems="start" columns={{ base: 1, sm: 2, lg: 3 }}>
          {recent.map(({ c }) => (
            <CollectionCard
              key={c.id}
              catalog={catalog}
              collection={c}
              ownership={ownership}
              mounted={mounted}
            />
          ))}
        </Grid>
      </Stack>

      {mounted && overall.owned > 0 ? (
        <HStack
          gap="3"
          justifyContent="flex-end"
          alignItems="center"
          borderColor="board.border"
          borderTopWidth="1px"
          pt="4"
          flexWrap="wrap"
        >
          <Button size="sm" variant="subtle" onClick={() => setExportOpen(true)}>
            <FaImage />
            進捗を画像で保存
          </Button>
        </HStack>
      ) : null}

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
