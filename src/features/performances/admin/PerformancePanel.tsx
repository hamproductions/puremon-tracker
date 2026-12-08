import type { ReactNode } from 'react';
import { Stack, HStack } from 'styled-system/jsx';
import { Card } from '~/components/ui/card';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';

export function PerformancePanel({
  title,
  description,
  headingAs = 'h2',
  headerExtra,
  contentGap = '4',
  children
}: {
  title: string;
  description?: string;
  headingAs?: 'h2' | 'h3';
  headerExtra?: ReactNode;
  contentGap?: '3' | '4';
  children: ReactNode;
}) {
  return (
    <Card.Root
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      p="4"
      bgColor="board.panelSolid"
      boxShadow="none"
      overflow="visible"
    >
      <Stack gap="2.5">
        <HStack gap="3" justifyContent="space-between" alignItems="start">
          <Stack gap="1" minW="0">
            <Heading as={headingAs} fontSize="md">
              {title}
            </Heading>
            {description ? (
              <Text color="fg.muted" fontSize="xs">
                {description}
              </Text>
            ) : null}
          </Stack>
          {headerExtra}
        </HStack>
        <Stack gap={contentGap === '3' ? '3' : '4'}>{children}</Stack>
      </Stack>
    </Card.Root>
  );
}
