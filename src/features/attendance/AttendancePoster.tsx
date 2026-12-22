import type { Ref } from 'react';
import { FaCheck } from 'react-icons/fa6';
import { Box, Center, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Figure, RepertoireProgress } from './AttendanceSummary';
import type { AttendanceStats } from './stats';

export function AttendancePoster({
  stats,
  ref
}: {
  stats: AttendanceStats;
  ref: Ref<HTMLDivElement>;
}) {
  const first = stats.history.at(-1)?.event.date;
  const last = stats.history[0]?.event.date;
  const songs = [...stats.heard, ...stats.unheard.map(({ song }) => ({ song, count: 0 }))];
  return (
    <Box aria-hidden="true" position="fixed" top="0" left="-9999px" pointerEvents="none">
      <Stack ref={ref} gap="6" w="600px" p="10" color="fg.default" bgColor="board.panelSolid">
        <Stack gap="1">
          <styled.div textStyle="display" color="accent.text" fontSize="2xl">
            ピュアリーモンスター参戦記録
          </styled.div>
          {first && last ? (
            <styled.div color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
              {[...new Set([first, last])].map((date) => date.replaceAll('-', '/')).join(' – ')}
            </styled.div>
          ) : null}
        </Stack>
        <HStack gap="12" alignItems="start">
          <Figure label="参戦" value={String(stats.history.length)} unit="公演" />
          <Figure
            label="聴いたオリジナル曲"
            value={String(stats.heard.length)}
            unit={`/ ${stats.repertoireTotal}曲`}
          />
          <Figure label="のべ" value={String(stats.songsPlayed)} unit="曲" />
        </HStack>
        <RepertoireProgress stats={stats} />
        <Grid rowGap="2" columnGap="6" gridTemplateColumns="repeat(2, minmax(0, 1fr))">
          {songs.map(({ song, count }) => (
            <HStack key={song.id} gap="2" minW="0" fontSize="sm">
              <Center
                flexShrink="0"
                borderColor={count ? 'accent.default' : 'border.default'}
                borderRadius="full"
                borderWidth="1px"
                w="5"
                h="5"
                color="accent.fg"
                bgColor={count ? 'accent.default' : 'transparent'}
              >
                {count ? <FaCheck size={10} /> : null}
              </Center>
              <styled.span
                flex="1"
                minW="0"
                color={count ? 'fg.default' : 'fg.muted'}
                fontWeight={count ? 'semibold' : 'normal'}
                truncate
              >
                {song.title}
              </styled.span>
              {count ? (
                <styled.span color="fg.muted" fontVariantNumeric="tabular-nums">
                  {count}
                </styled.span>
              ) : null}
            </HStack>
          ))}
        </Grid>
      </Stack>
    </Box>
  );
}
