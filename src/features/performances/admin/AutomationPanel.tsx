import { useState } from 'react';
import { FaArrowsRotate } from 'react-icons/fa6';
import { css } from 'styled-system/css';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { ToggleChevron } from '~/components/admin/ToggleChevron';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import type { PerformanceAutomation } from '~/features/performances/usePerformanceAutomation';
import type { PerformanceAutomationJob, PerformanceAutomationStatus } from '~/types/performance';
import { elapsedLabel, formatRunTime, jobLabel, nextCheckAt } from './automationLabels';

const TONE_CLASSES = {
  ok: css({ bgColor: { base: '#2f9e5b', _dark: '#4cc27c' } }),
  busy: css({ bgColor: 'accent.default' }),
  idle: css({ bgColor: 'board.dupBorder' }),
  error: css({ bgColor: 'red.9' })
};
const STALE_AFTER = 2 * 3_600_000;

function describe(status: PerformanceAutomationStatus, updating: boolean) {
  if (updating) return { tone: 'busy' as const, text: '更新中です。1分ほどかかります。' };
  if (status.failedRuns > 0 && status.failingSince)
    return {
      tone: 'error' as const,
      text: `自動更新が ${formatRunTime(status.failingSince)} から失敗しています（${status.failedRuns}回）`
    };
  if (!status.lastRunAt) return { tone: 'idle' as const, text: '自動更新はまだ実行されていません' };
  if (Date.now() - Date.parse(status.lastRunAt) > STALE_AFTER)
    return {
      tone: 'error' as const,
      text: `自動更新が止まっています（最終確認 ${elapsedLabel(status.lastRunAt)}）`
    };
  const next = status.jobs
    .filter((job) => job.status === 'pending')
    .sort((left, right) => nextCheckAt(left) - nextCheckAt(right))[0];
  return {
    tone: 'ok' as const,
    text: [
      `自動更新は正常（${elapsedLabel(status.lastRunAt)}）`,
      next ? `次は ${formatRunTime(nextCheckAt(next))} ${next.title}` : ''
    ]
      .filter(Boolean)
      .join(' · ')
  };
}

export function AutomationPanel({
  automation,
  setlistPerformanceIds,
  onOpenPerformance
}: {
  automation: PerformanceAutomation;
  setlistPerformanceIds: ReadonlySet<string>;
  onOpenPerformance: (performanceId: string) => void;
}) {
  const { query, status, updating } = automation;
  const [open, setOpen] = useState(false);

  if (!status)
    return (
      <HStack
        gap="3"
        justifyContent="space-between"
        borderColor="board.border"
        borderRadius="2xl"
        borderWidth="1px"
        minH="14"
        px="4"
        bgColor="board.panelSolid"
      >
        <Text role="status" color="fg.muted" fontSize="sm">
          {query.isError ? '自動更新の状態を読み込めませんでした' : '自動更新の状態を確認中'}
        </Text>
        {query.isError ? (
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
            再読み込み
          </Button>
        ) : null}
      </HStack>
    );

  const { tone, text } = describe(status, updating);
  return (
    <Box
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      px="4"
      bgColor="board.panelSolid"
    >
      <HStack gap="3" justifyContent="space-between" minH="14" py="2" flexWrap="wrap">
        <HStack flex="1 1 16rem" gap="2.5" minW="0">
          <Box
            className={TONE_CLASSES[tone]}
            aria-hidden="true"
            flexShrink="0"
            borderRadius="full"
            w="2.5"
            h="2.5"
          />
          <Text role="status" minW="0" fontSize="sm" lineClamp="2">
            {text}
          </Text>
        </HStack>
        <HStack gap="1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-controls="automation-jobs"
            onClick={() => setOpen((current) => !current)}
          >
            予定 {status.jobs.filter((job) => job.status !== 'cancelled').length}件
            <ToggleChevron open={open} />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={updating}
            onClick={() => void automation.runNow()}
          >
            <FaArrowsRotate aria-hidden="true" />
            今すぐ更新
          </Button>
        </HStack>
      </HStack>
      <Box id="automation-jobs" hidden={!open}>
        {status.lastError ? (
          <Text
            borderColor="board.border"
            borderTopWidth="1px"
            py="2"
            color="red.11"
            fontSize="xs"
            overflowWrap="anywhere"
          >
            {status.lastError}
          </Text>
        ) : null}
        <Stack as="ul" gap="0" maxH="80" pb="2" listStyle="none" overflowY="auto">
          {status.jobs.map((job) => (
            <JobRow
              key={job.eventId}
              job={job}
              hasSetlist={Boolean(
                job.performanceId && setlistPerformanceIds.has(job.performanceId)
              )}
              disabled={updating}
              automation={automation}
              onOpenPerformance={onOpenPerformance}
            />
          ))}
        </Stack>
      </Box>
    </Box>
  );
}

function JobRow({
  job,
  hasSetlist,
  disabled,
  automation,
  onOpenPerformance
}: {
  job: PerformanceAutomationJob;
  hasSetlist: boolean;
  disabled: boolean;
  automation: PerformanceAutomation;
  onOpenPerformance: (performanceId: string) => void;
}) {
  const past = Date.parse(job.dueAt) <= Date.now();
  return (
    <HStack
      as="li"
      gap="3"
      justifyContent="space-between"
      borderColor="board.border"
      borderTopWidth="1px"
      py="2"
      flexWrap="wrap"
    >
      <Stack flex="1 1 16rem" gap="0.5" alignItems="start" minW="0">
        {job.performanceId ? (
          <styled.button
            type="button"
            onClick={() => onOpenPerformance(job.performanceId as string)}
            cursor="pointer"
            fontSize="sm"
            fontWeight="semibold"
            textAlign="left"
            lineClamp="1"
            _hover={{ textDecoration: 'underline' }}
          >
            {job.title}
          </styled.button>
        ) : (
          <Text fontSize="sm" fontWeight="semibold" lineClamp="1">
            {job.title}
          </Text>
        )}
        <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
          {job.date.replaceAll('-', '/')} · {jobLabel(job, hasSetlist)}
        </Text>
      </Stack>
      <HStack gap="1">
        {hasSetlist ? null : job.status === 'cancelled' ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void automation.resume(job.eventId)}
          >
            対象に戻す
          </Button>
        ) : (
          <>
            {past ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => void automation.retry(job.eventId)}
              >
                もう一度探す
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void automation.dismiss(job.eventId)}
            >
              対象外にする
            </Button>
          </>
        )}
      </HStack>
    </HStack>
  );
}
