import { FaArrowUpRightFromSquare } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import { formatDateTime, sourceUrlIsHttp } from '~/features/performances/format';
import type { PerformanceInboxPost, PerformanceMember } from '~/types/performance';
import { PerformancePanel } from './PerformancePanel';

interface PerformanceInboxProps {
  posts: PerformanceInboxPost[];
  members: PerformanceMember[];
  selectedPostId: string;
  loading: boolean;
  error: string;
  onSelect: (postId: string) => void;
  onOpenPerformance: (performanceId: string) => void;
  onAttachSlot?: (post: PerformanceInboxPost, slot: InboxSlot, index: number) => void;
  onCreateSlot?: (post: PerformanceInboxPost, slot: InboxSlot, index: number) => void;
  attachTargetLabel?: string;
  attachedSourceSlots?: { sourceId: string; slotIndex: number }[];
  onRetry: () => void;
}

type InboxSlot = NonNullable<PerformanceInboxPost['slots']>[number];

function slotIndex(slot: InboxSlot, index: number) {
  return slot.slotIndex ?? index;
}

function slotIsAssigned(slot: InboxSlot) {
  return (
    Boolean(slot.performanceId) ||
    slot.matchStatus === 'draft' ||
    slot.matchStatus === 'published' ||
    slot.matchStatus === 'unpublished'
  );
}

function slotStatusLabel(slot: InboxSlot) {
  if (slot.matchStatus === 'draft') return '下書きあり';
  if (slot.matchStatus === 'published') return '公開中';
  if (slot.matchStatus === 'unpublished') return '非公開';
  if (slot.performanceId) return '公演枠に割当済み';
  if (slot.matchStatus === 'unmatched' || !slot.matchStatus) return '未割当';
  return '';
}

function slotIsAttached(
  post: PerformanceInboxPost,
  slot: InboxSlot,
  index: number,
  attachedSourceSlots?: { sourceId: string; slotIndex: number }[]
) {
  return attachedSourceSlots?.some(
    (sourceSlot) =>
      sourceSlot.sourceId === post.source.id && sourceSlot.slotIndex === slotIndex(slot, index)
  );
}

function unassignedSummary(
  post: PerformanceInboxPost,
  attachedSourceSlots?: { sourceId: string; slotIndex: number }[]
) {
  const slots = post.slots ?? [];
  const unassigned = slots.filter(
    (slot, index) =>
      !slotIsAssigned(slot) && !slotIsAttached(post, slot, index, attachedSourceSlots)
  ).length;
  return `セットリスト${slots.length}件中${unassigned}件が未割当`;
}

export function PerformanceInbox({
  posts,
  members,
  selectedPostId,
  loading,
  error,
  onSelect,
  onOpenPerformance,
  onAttachSlot,
  onCreateSlot,
  attachTargetLabel,
  attachedSourceSlots,
  onRetry
}: PerformanceInboxProps) {
  const selected = posts.find((post) => post.postId === selectedPostId);
  const author = selected?.source.authorMemberId
    ? members.find((member) => member.id === selected.source.authorMemberId)
    : undefined;

  return (
    <PerformancePanel
      title="メンバー投稿"
      headingAs="h3"
      headerExtra={
        <Text color="fg.muted" fontSize="xs">
          {posts.length}
        </Text>
      }
      contentGap="3"
    >
      {loading ? (
        <Text color="fg.muted" fontSize="sm">
          投稿を読み込んでいます
        </Text>
      ) : null}
      {error ? (
        <Stack gap="2">
          <Text color="red.11" fontSize="sm">
            投稿を読み込めませんでした。詳細: {error}
          </Text>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            再読み込み
          </Button>
        </Stack>
      ) : null}
      {!loading && !error && posts.length === 0 ? (
        <Text color="fg.muted" fontSize="sm">
          確認する投稿はありません
        </Text>
      ) : null}
      {posts.length > 0 ? (
        <Stack gap="1.5" maxH="64" overflowY="auto">
          {posts.map((post) => {
            const postAuthor = post.source.authorMemberId
              ? members.find((member) => member.id === post.source.authorMemberId)
              : undefined;
            return (
              <Button
                key={post.postId}
                type="button"
                variant="outline"
                aria-pressed={selectedPostId === post.postId}
                onClick={() => onSelect(post.postId)}
                justifyContent="start"
                borderColor={selectedPostId === post.postId ? 'accent.default' : 'board.border'}
                h="auto"
                minH="0"
                py="2"
                px="3"
                textAlign="left"
                bgColor={selectedPostId === post.postId ? 'accent.subtle' : undefined}
                whiteSpace="normal"
              >
                <Stack gap="0.5" alignItems="start" w="full" minW="0">
                  <Text fontSize="sm" fontWeight="semibold" lineClamp="2">
                    {post.source.title || post.text.slice(0, 72)}
                  </Text>
                  <Text color="fg.muted" fontSize="xs">
                    {[postAuthor?.name ?? '投稿', formatDateTime(post.postedAt)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {post.slots?.length ? (
                    <Text color="fg.muted" fontSize="xs">
                      {unassignedSummary(post, attachedSourceSlots)}
                    </Text>
                  ) : null}
                </Stack>
              </Button>
            );
          })}
        </Stack>
      ) : null}
      {selected ? (
        <Box borderColor="board.border" borderTopWidth="1px" pt="3">
          <Stack gap="2">
            <Text color="fg.muted" fontSize="xs">
              {author?.name ?? selected.source.title}
            </Text>
            {attachTargetLabel ? (
              <Text color="accent.default" fontSize="xs" overflowWrap="anywhere">
                追加先の下書き · {attachTargetLabel}
              </Text>
            ) : null}
            <Text fontSize="sm" overflowWrap="anywhere" whiteSpace="pre-wrap">
              {selected.text}
            </Text>
            {selected.source.mediaUrls.filter(sourceUrlIsHttp).length > 0 ? (
              <Grid gap="2" gridTemplateColumns="repeat(2, minmax(0, 1fr))">
                {selected.source.mediaUrls.filter(sourceUrlIsHttp).map((url, index) => (
                  <styled.a
                    key={`${url}-${index}`}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`投稿画像 ${index + 1} を開く`}
                  >
                    <styled.img
                      src={url}
                      alt={`投稿画像 ${index + 1}`}
                      objectFit="cover"
                      borderRadius="md"
                      w="full"
                      maxH="48"
                    />
                  </styled.a>
                ))}
              </Grid>
            ) : null}
            {sourceUrlIsHttp(selected.source.url) ? (
              <styled.a
                href={selected.source.url}
                target="_blank"
                rel="noreferrer"
                display="inline-flex"
                gap="1"
                alignItems="center"
                color="accent.default"
                textDecoration="underline"
                fontSize="sm"
              >
                投稿を開く <FaArrowUpRightFromSquare aria-hidden="true" />
              </styled.a>
            ) : null}
            {selected.slots?.length ? (
              <Stack gap="1">
                <Text color="fg.muted" fontSize="xs">
                  {unassignedSummary(selected, attachedSourceSlots)}
                </Text>
                {selected.slots.map((slot, index) => {
                  const sourceSlotIndex = slotIndex(slot, index);
                  const attached = slotIsAttached(selected, slot, index, attachedSourceSlots);
                  return (
                    <HStack key={`${sourceSlotIndex}-${slot.label}`} gap="2" alignItems="start">
                      <Text flex="1" minW="0" fontSize="xs" overflowWrap="anywhere">
                        {sourceSlotIndex + 1}. {slot.label || 'セットリスト'} ·{' '}
                        {attached ? '下書きに追加済み' : slotStatusLabel(slot)}
                      </Text>
                      {attached ? null : slot.performanceId ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onOpenPerformance(slot.performanceId as string)}
                        >
                          公演枠を開く
                        </Button>
                      ) : !slotIsAssigned(slot) && attachTargetLabel && onAttachSlot ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onAttachSlot(selected, slot, index)}
                        >
                          下書きに追加
                        </Button>
                      ) : !slotIsAssigned(slot) && onCreateSlot ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onCreateSlot(selected, slot, index)}
                        >
                          新しい下書きで編集
                        </Button>
                      ) : null}
                    </HStack>
                  );
                })}
                {!attachTargetLabel &&
                selected.slots.some(
                  (slot, index) =>
                    !slotIsAssigned(slot) &&
                    !slotIsAttached(selected, slot, index, attachedSourceSlots)
                ) ? (
                  <Text color="fg.muted" fontSize="xs">
                    既存の下書きに追加するには、下書きを選択してください。
                  </Text>
                ) : null}
              </Stack>
            ) : null}
          </Stack>
        </Box>
      ) : null}
    </PerformancePanel>
  );
}
