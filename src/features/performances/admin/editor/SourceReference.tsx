import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { PerformanceState } from '~/features/performances/components';
import { sourceUrlIsHttp } from '~/features/performances/format';
import type { PerformanceSource } from '~/types/performance';
import { SOURCE_KIND_LABELS } from '../draftChangeLabels';
import type { EditorDraft } from './draft';

export function SourceReference({ source }: { source: PerformanceSource }) {
  if (!sourceUrlIsHttp(source.url)) return null;
  return (
    <Link
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${source.title || '出典'}を開く`}
      display="inline-flex"
      alignItems="center"
      alignSelf="start"
      maxW="full"
      minH="11"
      textDecoration="underline"
      fontSize="sm"
      fontWeight="semibold"
      overflowWrap="anywhere"
    >
      {source.title || source.url}
    </Link>
  );
}

export function OriginalEvidence({ draft }: { draft: EditorDraft }) {
  const ids = new Set([
    ...draft.event.evidence.map((evidence) => evidence.sourceId),
    ...draft.performance.sourceIds,
    ...draft.performance.entries.flatMap((entry) =>
      entry.evidence.map((evidence) => evidence.sourceId)
    ),
    ...draft.performance.participation.flatMap((item) =>
      item.evidence.map((evidence) => evidence.sourceId)
    )
  ]);
  const sources = draft.sources.filter((source) => ids.has(source.id));
  return (
    <Stack gap="3">
      {sources.length === 0 ? (
        <PerformanceState
          title="登録済みの出典はありません"
          description="下の「出典ライブラリ」から追加してください。"
        />
      ) : (
        sources.map((source, index) => (
          <Box
            key={source.id}
            borderColor="board.border"
            borderTopWidth={index === 0 ? '0' : '1px'}
            minW="0"
            py="3"
          >
            <Stack gap="2">
              <HStack gap="2" justifyContent="space-between" alignItems="start">
                <Stack gap="0.5">
                  <SourceReference source={source} />
                  <Text color="fg.muted" fontSize="xs">
                    {SOURCE_KIND_LABELS[source.kind]}
                  </Text>
                </Stack>
              </HStack>
              {source.excerpt ? (
                <Text color="fg.muted" fontSize="sm" whiteSpace="pre-wrap">
                  {source.excerpt}
                </Text>
              ) : null}
              {source.mediaUrls.map((url, index) =>
                sourceUrlIsHttp(url) ? (
                  <styled.a
                    key={`${source.id}-${index}`}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <styled.img
                      src={url}
                      alt={`${source.title}の画像 ${index + 1}`}
                      loading="lazy"
                      objectFit="contain"
                      borderColor="board.border"
                      borderRadius="lg"
                      borderWidth="1px"
                      maxW="full"
                      maxH="60vh"
                    />
                  </styled.a>
                ) : null
              )}
            </Stack>
          </Box>
        ))
      )}
    </Stack>
  );
}
