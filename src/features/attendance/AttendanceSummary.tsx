import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Text } from '~/components/ui/text';
import type { AttendanceStats } from './stats';

export function Figure({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <Stack gap="0.5">
      <Text color="fg.muted" fontSize="sm">
        {label}
      </Text>
      <Text
        fontSize={{ base: '3xl', md: '4xl' }}
        fontWeight="bold"
        fontVariantNumeric="tabular-nums"
        lineHeight="1.2"
      >
        {value}
        <styled.span ml="1" fontSize="sm" fontWeight="medium">
          {unit}
        </styled.span>
      </Text>
    </Stack>
  );
}

export function RepertoireProgress({ stats }: { stats: AttendanceStats }) {
  const percent = stats.repertoireTotal
    ? Math.round((stats.heard.length / stats.repertoireTotal) * 100)
    : 0;
  return (
    <Box
      role="progressbar"
      aria-label="聴いたオリジナル曲"
      aria-valuemin={0}
      aria-valuemax={stats.repertoireTotal}
      aria-valuenow={stats.heard.length}
      borderRadius="full"
      h="2"
      bgColor="bg.muted"
      overflow="hidden"
    >
      <Box style={{ width: `${percent}%` }} h="full" bgColor="accent.default" />
    </Box>
  );
}

export function AttendanceSummary({ stats }: { stats: AttendanceStats }) {
  const first = stats.history.at(-1)?.event.date;
  const remaining = stats.repertoireTotal - stats.heard.length;
  return (
    <Stack gap="4" p="4">
      <HStack justifyContent="space-between" alignItems="baseline" flexWrap="wrap">
        <Text fontWeight="bold">ピュアリーモンスター参戦記録</Text>
        {first ? (
          <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
            {first.replaceAll('-', '/')}から
          </Text>
        ) : null}
      </HStack>
      <HStack gap={{ base: '6', md: '12' }} alignItems="start" flexWrap="wrap">
        <Figure label="参戦" value={String(stats.history.length)} unit="公演" />
        <Figure
          label="聴いたオリジナル曲"
          value={String(stats.heard.length)}
          unit={`/ ${stats.repertoireTotal}曲`}
        />
        <Figure label="のべ" value={String(stats.songsPlayed)} unit="曲" />
      </HStack>
      <Stack gap="1.5">
        <RepertoireProgress stats={stats} />
        <Text color="fg.muted" fontSize="xs">
          {remaining > 0
            ? `オリジナル曲コンプまであと${remaining}曲`
            : 'オリジナル曲をすべて聴きました'}
        </Text>
      </Stack>
      {stats.heard.length > 0 ? (
        <Stack gap="1">
          <Text color="fg.muted" fontSize="xs">
            よく聴いたオリジナル曲
          </Text>
          <HStack rowGap="1" columnGap="4" flexWrap="wrap">
            {stats.heard.slice(0, 3).map(({ song, count }) => (
              <Text key={song.id} fontSize="sm" fontWeight="semibold">
                {song.title}
                <styled.span ml="1.5" color="fg.muted" fontWeight="normal">
                  {count}公演
                </styled.span>
              </Text>
            ))}
          </HStack>
        </Stack>
      ) : null}
    </Stack>
  );
}
