import { HStack, Stack } from 'styled-system/jsx';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import { PerformanceTag } from '~/features/performances/components';
import { formatDate, getPerformanceVenue } from '~/features/performances/format';
import type { PerformanceEvent, PerformanceRecord } from '~/types/performance';

export function EditorTitle({
  event,
  performance,
  statusLabel,
  published
}: {
  event: PerformanceEvent;
  performance: PerformanceRecord;
  statusLabel: string;
  published: boolean;
}) {
  const title = event.title || '新しいイベント';
  return (
    <Stack gap="0.5" minW="0">
      <HStack gap="2" minW="0">
        <PerformanceTag kind={published ? 'eventRelease' : 'neutral'}>{statusLabel}</PerformanceTag>
        <Heading as="h2" title={title} minW="0" fontSize="lg" lineClamp={1}>
          {title}
        </Heading>
      </HStack>
      <Text color="fg.muted" fontSize="sm" truncate>
        {[
          event.date ? formatDate(event.date) : '',
          getPerformanceVenue(performance, event),
          performance.label
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </Stack>
  );
}
