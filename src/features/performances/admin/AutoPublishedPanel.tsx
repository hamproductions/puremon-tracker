import { useState } from 'react';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { useToaster } from '~/context/ToasterContext';
import { formatDate, getEvent, getSongTitle } from '~/features/performances/format';
import { performancePath } from '~/features/performances/urls';
import type { usePerformanceAdminActions } from '~/features/performances/usePerformanceCatalog';
import type { PerformanceCatalog, PerformanceEvent, PerformanceRecord } from '~/types/performance';
import { toAppUrl } from '~/utils/url';
import { isAutoPublished } from '../../../../scripts/performances/auto-publish.mjs';
import { baseRevision, draftPayload, makeDraft } from './editor/draft';
import { splitNotes } from './editor/reviewNotes';
import { PerformancePanel } from './PerformancePanel';

export function confirmedPayload(
  catalog: PerformanceCatalog,
  performance: PerformanceRecord,
  event: PerformanceEvent
) {
  const notes = splitNotes(performance.notes).publicNotes;
  return draftPayload(makeDraft(catalog, { ...performance, notes }, event), event.version);
}

export function AutoPublishedPanel({
  catalog,
  actions
}: {
  catalog: PerformanceCatalog;
  actions: ReturnType<typeof usePerformanceAdminActions>;
}) {
  const { toast } = useToaster();
  const [workingId, setWorkingId] = useState('');
  const items = catalog.performances
    .flatMap((performance) => {
      const event = getEvent(catalog, performance.eventId);
      return event && isAutoPublished(performance) ? [{ performance, event }] : [];
    })
    .sort((a, b) => b.event.date.localeCompare(a.event.date));
  if (items.length === 0) return null;

  const run = async (id: string, action: () => Promise<void>, title: string) => {
    setWorkingId(id);
    try {
      await action();
      toast({ title, type: 'success' });
    } catch (error) {
      toast({
        title: '完了できませんでした',
        description: error instanceof Error ? error.message : undefined,
        type: 'error'
      });
    } finally {
      setWorkingId('');
    }
  };

  return (
    <PerformancePanel title="自動で公開したセットリスト">
      <Box>
        {items.map(({ performance, event }) => (
          <Stack
            key={performance.id}
            gap="2"
            borderColor="board.border"
            borderTopWidth="1px"
            py="3"
            _first={{ borderTopWidth: '0', pt: '0' }}
            _last={{ pb: '0' }}
          >
            <Stack gap="0.5">
              <Text color="fg.muted" fontSize="xs">
                {formatDate(event.date)}
              </Text>
              <Link
                href={toAppUrl(performancePath(performance, event))}
                color="fg.default"
                fontSize="sm"
                fontWeight="bold"
                overflowWrap="anywhere"
              >
                {event.title}
              </Link>
              <Text fontSize="sm">
                {performance.entries
                  .filter((entry) => entry.kind === 'song')
                  .sort((a, b) => a.position - b.position)
                  .map((entry) => getSongTitle(catalog, entry))
                  .join(' / ')}
              </Text>
            </Stack>
            <HStack gap="2" flexWrap="wrap">
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(workingId)}
                onClick={() =>
                  void run(
                    performance.id,
                    async () => {
                      const saved = await actions.save(
                        confirmedPayload(catalog, performance, event),
                        baseRevision(performance) ?? null
                      );
                      if (!saved.revisionId) throw new Error('Saved revision is missing.');
                      await actions.publish(saved.revisionId);
                    },
                    '確定しました'
                  )
                }
                minH="11"
              >
                このままでOK
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(workingId)}
                onClick={() =>
                  void run(
                    performance.id,
                    () => actions.unpublish(performance.id),
                    '公開を取り下げました'
                  )
                }
                minH="11"
                color="red.11"
              >
                公開をやめる
              </Button>
            </HStack>
          </Stack>
        ))}
      </Box>
    </PerformancePanel>
  );
}
