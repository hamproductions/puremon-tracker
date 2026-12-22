import type { useQuery } from '@tanstack/react-query';
import { FaRotateLeft } from 'react-icons/fa6';
import { Grid, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import { PerformanceTag } from '~/features/performances/components';
import { formatDateTime } from '~/features/performances/format';
import type { PerformanceRevisionSummary } from '~/types/performance';
import { displayValue, type DraftChange } from '../draftChangeLabels';
import { PerformancePanel } from '../PerformancePanel';

const REVISION_STATUS_LABELS: Record<string, string> = {
  published: '公開中',
  draft: '下書き',
  unpublished: '非公開',
  superseded: '過去の下書き'
};

export function HistoryTab({
  changes,
  memberNames,
  revisionsQuery,
  isNew,
  currentRevisionId,
  working,
  onRestore
}: {
  changes: DraftChange[];
  memberNames: ReadonlyMap<string, string>;
  revisionsQuery: ReturnType<typeof useQuery<PerformanceRevisionSummary[]>>;
  isNew: boolean;
  currentRevisionId: string | null;
  working: boolean;
  onRestore: (revision: PerformanceRevisionSummary) => void;
}) {
  const revisions = revisionsQuery.data ?? [];
  return (
    <Stack gap="4">
      <PerformancePanel title={`未保存の変更 · ${changes.length}件`}>
        {changes.length > 0 ? (
          <Stack gap="3">
            {changes.map(({ key, label, before, after }, index) => (
              <Grid
                key={key}
                gap="2"
                borderColor="board.border"
                borderTopWidth={index === 0 ? '0' : '1px'}
                pt={index === 0 ? '0' : '3'}
                columns={{ base: 1, md: 3 }}
              >
                <Text fontSize="sm" fontWeight="semibold">
                  {label}
                </Text>
                {[
                  { heading: '保存時', value: before },
                  { heading: '今回の編集', value: after }
                ].map(({ heading, value }) => (
                  <Stack key={heading} gap="0.5" minW="0">
                    <Text color="fg.muted" fontSize="xs">
                      {heading}
                    </Text>
                    <Text fontSize="xs" overflowWrap="anywhere" whiteSpace="pre-wrap">
                      {displayValue(value, memberNames)}
                    </Text>
                  </Stack>
                ))}
              </Grid>
            ))}
          </Stack>
        ) : (
          <Text color="fg.muted" fontSize="sm">
            保存済みの内容からの変更はありません。
          </Text>
        )}
      </PerformancePanel>
      <PerformancePanel title="保存履歴" description="復元すると、新しい下書きとして保存されます。">
        {isNew ? (
          <Text color="fg.muted" fontSize="sm">
            まだ保存されていません。
          </Text>
        ) : revisionsQuery.isPending ? (
          <Text color="fg.muted" fontSize="sm">
            履歴を読み込んでいます。
          </Text>
        ) : revisionsQuery.isError ? (
          <Stack gap="2" alignItems="start">
            <Text color="red.11" fontSize="sm">
              履歴を読み込めませんでした: {revisionsQuery.error.message}
            </Text>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void revisionsQuery.refetch()}
            >
              再読み込み
            </Button>
          </Stack>
        ) : (
          <Stack gap="0">
            {revisions.map((revision, index) => (
              <HStack
                key={revision.revisionId}
                gap="3"
                justifyContent="space-between"
                borderColor="board.border"
                borderTopWidth={index === 0 ? '0' : '1px'}
                minH="12"
                py="2"
              >
                <Stack gap="0.5">
                  <Text fontSize="sm" fontWeight="semibold">
                    #{revision.revisionNumber} ·{' '}
                    {REVISION_STATUS_LABELS[revision.status] ?? revision.status}
                  </Text>
                  <Text color="fg.muted" fontSize="xs">
                    {formatDateTime(revision.createdAt)}
                  </Text>
                </Stack>
                {revision.revisionId === currentRevisionId ? (
                  <PerformanceTag>現在</PerformanceTag>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={working}
                    onClick={() => onRestore(revision)}
                  >
                    <FaRotateLeft />
                    復元
                  </Button>
                )}
              </HStack>
            ))}
          </Stack>
        )}
      </PerformancePanel>
    </Stack>
  );
}
