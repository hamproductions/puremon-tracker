import { Stack, styled } from 'styled-system/jsx';
import { Panel } from './panel';
import { Skeleton } from './skeleton';

export function LoadingRows({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <Panel role="status">
      <styled.span srOnly>{label}</styled.span>
      <Stack aria-hidden="true" gap="5">
        {Array.from({ length: rows }, (_, index) => (
          <Stack key={index} gap="2">
            <Skeleton w="60%" h="5" _motionReduce={{ animation: 'none' }} />
            <Skeleton w="35%" h="3.5" _motionReduce={{ animation: 'none' }} />
          </Stack>
        ))}
      </Stack>
    </Panel>
  );
}
