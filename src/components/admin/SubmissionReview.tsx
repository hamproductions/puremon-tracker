import { useState } from 'react';
import { FaCheck, FaXmark } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import { PerformanceState } from '~/features/performances/components';
import { StatusBadge } from '~/components/submit/StatusBadge';
import { useToaster } from '~/context/ToasterContext';
import { catalogActions } from '~/hooks/useCatalog';
import type { SubmissionQueue } from '~/hooks/useSubmissionQueue';
import { deleteBromideImage } from '~/lib/storage';
import type { Catalog, Submission } from '~/types';
import { DEFAULT_BROMIDE_ASPECT, bromideAspectRatio } from '~/utils/aspect';
import { bromideLabel } from '~/utils/stats';

const Img = styled('img');

export function SubmissionReview({ catalog, queue }: { catalog: Catalog; queue: SubmissionQueue }) {
  const { toast } = useToaster();
  const { pending, processed, setStatus } = queue;
  const [workingId, setWorkingId] = useState('');
  const byId = new Map(catalog.bromides.map((bromide) => [bromide.id, bromide]));

  async function review(submission: Submission, action: (submission: Submission) => Promise<void>) {
    setWorkingId(submission.id);
    await action(submission);
    setWorkingId('');
  }

  const approve = async (sub: Submission) => {
    let changed: boolean;
    try {
      changed = await setStatus(sub, 'approved');
    } catch {
      toast({ title: '承認できませんでした', type: 'error' });
      return;
    }
    if (!changed) {
      toast({ title: 'この投稿はすでに処理済みです', type: 'info' });
      return;
    }
    const saved = await catalogActions
      .setBromideImage(sub.bromideId, sub.imageUrl)
      .catch(() => false);
    toast(
      saved
        ? { title: '承認しました', type: 'success' }
        : { title: '承認しましたが、画像を登録できませんでした', type: 'error' }
    );
  };

  const reject = async (sub: Submission) => {
    try {
      const changed = await setStatus(sub, 'rejected');
      if (changed) await deleteBromideImage(sub.imageUrl);
      toast({
        title: changed ? '却下しました' : 'この投稿はすでに処理済みです',
        type: 'info'
      });
    } catch {
      toast({ title: '却下に失敗しました', type: 'error' });
    }
  };

  return (
    <Stack gap="6">
      <Stack gap="3">
        <HStack gap="2" alignItems="baseline">
          <Heading fontSize="md">承認待ち</Heading>
          <Text color="fg.muted" fontSize="sm">
            {pending.length}件
          </Text>
        </HStack>

        {queue.error ? (
          <PerformanceState title="投稿を読み込めませんでした">
            <Button variant="outline" onClick={() => void queue.refetch()}>
              再読み込み
            </Button>
          </PerformanceState>
        ) : pending.length === 0 ? (
          <PerformanceState title="承認待ちの投稿はありません" />
        ) : (
          <Grid gap="3" gridTemplateColumns="repeat(auto-fill, minmax(min(11rem, 100%), 1fr))">
            {pending.map((s) => {
              const bromide = byId.get(s.bromideId);
              return (
                <Stack
                  key={s.id}
                  gap="0"
                  borderColor="board.border"
                  borderRadius="2xl"
                  borderWidth="1px"
                  bgColor="board.panelSolid"
                  overflow="hidden"
                >
                  <Box
                    style={{
                      aspectRatio: bromide
                        ? bromideAspectRatio(bromide)
                        : `${DEFAULT_BROMIDE_ASPECT} / 1`
                    }}
                    position="relative"
                    bgColor="board.tile"
                  >
                    <Img
                      src={s.imageUrl}
                      alt=""
                      inset="0"
                      position="absolute"
                      objectFit="cover"
                      w="full"
                      h="full"
                    />
                  </Box>
                  <Stack gap="2" p="3">
                    <Text fontSize="sm" fontWeight="bold" truncate>
                      {bromide ? bromideLabel(catalog, bromide) : s.bromideId}
                    </Text>
                    <Text color="fg.muted" fontSize="xs" truncate>
                      {s.submittedHandle ? `@${s.submittedHandle}` : 'ログインユーザー'}
                    </Text>
                    {s.note ? (
                      <Text color="fg.default" fontSize="xs" lineClamp={2}>
                        {s.note}
                      </Text>
                    ) : null}
                    <HStack gap="2" pt="1">
                      <Button
                        size="sm"
                        loading={workingId === s.id}
                        disabled={Boolean(workingId)}
                        onClick={() => void review(s, approve)}
                        flex="1"
                      >
                        <FaCheck />
                        承認
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(workingId)}
                        onClick={() => void review(s, reject)}
                        flex="1"
                      >
                        <FaXmark />
                        却下
                      </Button>
                    </HStack>
                  </Stack>
                </Stack>
              );
            })}
          </Grid>
        )}
      </Stack>

      {processed.length > 0 ? (
        <Stack gap="2">
          <Heading fontSize="md">最近の処理</Heading>
          <Stack gap="2">
            {processed.map((s) => {
              const bromide = byId.get(s.bromideId);
              return (
                <HStack
                  key={s.id}
                  gap="3"
                  borderColor="board.border"
                  borderRadius="lg"
                  borderWidth="1px"
                  p="2.5"
                  bgColor="board.panelSolid"
                >
                  <Box
                    style={{
                      aspectRatio: bromide
                        ? bromideAspectRatio(bromide)
                        : `${DEFAULT_BROMIDE_ASPECT} / 1`
                    }}
                    flexShrink={0}
                    borderRadius="md"
                    w="14"
                    bgColor="board.tile"
                    overflow="hidden"
                  >
                    <Img src={s.imageUrl} alt="" objectFit="cover" w="full" h="full" />
                  </Box>
                  <Text flex="1" minW="0" fontSize="sm" fontWeight="bold" truncate>
                    {bromide ? bromideLabel(catalog, bromide) : s.bromideId}
                  </Text>
                  <StatusBadge status={s.status} />
                </HStack>
              );
            })}
          </Stack>
        </Stack>
      ) : null}
    </Stack>
  );
}
