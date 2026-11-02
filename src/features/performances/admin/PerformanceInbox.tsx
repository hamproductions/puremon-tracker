import { FaArrowUpRightFromSquare } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Card } from '~/components/ui/card';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import { formatDateTime, sourceUrlIsHttp } from '~/features/performances/format';
import type { PerformanceInboxPost, PerformanceMember } from '~/types/performance';

interface PerformanceInboxProps {
  posts: PerformanceInboxPost[];
  members: PerformanceMember[];
  selectedPostId: string;
  loading: boolean;
  error: string;
  onSelect: (postId: string) => void;
  onOpenPerformance: (performanceId: string) => void;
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

export function PerformanceInbox({
  posts,
  members,
  selectedPostId,
  loading,
  error,
  onSelect,
  onOpenPerformance,
  onRetry
}: PerformanceInboxProps) {
  const selected = posts.find((post) => post.postId === selectedPostId);
  const author = selected?.source.authorMemberId
    ? members.find((member) => member.id === selected.source.authorMemberId)
    : undefined;

  return (
    <Card.Root borderColor="board.border" bgColor="board.panel">
      <Card.Body>
        <Stack gap="3">
          <HStack justifyContent="space-between" alignItems="center">
            <Heading as="h3" fontSize="md">
              メンバー投稿
            </Heading>
            <Text color="fg.muted" fontSize="xs">
              {posts.length}
            </Text>
          </HStack>
          {loading ? (
            <Text color="fg.muted" fontSize="sm">
              投稿を読み込んでいます
            </Text>
          ) : null}
          {error ? (
            <Stack gap="2">
              <Text color="red.11" fontSize="sm">
                {error}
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
                          未割当 {post.slots.filter((slot) => !slotIsAssigned(slot)).length} /{' '}
                          {post.slots.length} セットリスト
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
                      未割当 {selected.slots.filter((slot) => !slotIsAssigned(slot)).length} /{' '}
                      {selected.slots.length} セットリスト
                    </Text>
                    {selected.slots.map((slot, index) => (
                      <HStack
                        key={`${slotIndex(slot, index)}-${slot.label}`}
                        gap="2"
                        alignItems="start"
                      >
                        <Text flex="1" minW="0" fontSize="xs" overflowWrap="anywhere">
                          {slotIndex(slot, index) + 1}. {slot.label || 'セットリスト'} ·{' '}
                          {slotStatusLabel(slot)}
                        </Text>
                        {slot.performanceId ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => onOpenPerformance(slot.performanceId as string)}
                          >
                            公演枠を開く
                          </Button>
                        ) : null}
                      </HStack>
                    ))}
                  </Stack>
                ) : null}
              </Stack>
            </Box>
          ) : null}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
