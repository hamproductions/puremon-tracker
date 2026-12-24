import { Box, HStack } from 'styled-system/jsx';
import { token } from 'styled-system/tokens';
import type { MemberProgress } from '~/utils/stats';

export const GROUP_COLOR = token.var('colors.accent.default');

export function MemberBar({ parts, label }: { parts: MemberProgress[]; label: string }) {
  const total = parts.reduce((sum, part) => sum + part.total, 0);
  const owned = parts.reduce((sum, part) => sum + part.owned, 0);
  return (
    <HStack
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={owned}
      aria-valuetext={`${total}枚中${owned}枚`}
      gap="3px"
      w="full"
      h="2.5"
    >
      {parts.map((part) => {
        const color = part.member?.color ?? GROUP_COLOR;
        return (
          <Box
            key={part.key}
            style={{
              flexGrow: part.total,
              backgroundColor: `color-mix(in srgb, ${color} 26%, transparent)`
            }}
            flexBasis="0"
            borderRadius="sm"
            h="full"
            overflow="hidden"
          >
            <Box
              style={{
                width: `${part.total ? (part.owned / part.total) * 100 : 0}%`,
                backgroundColor: color
              }}
              h="full"
              transition="width 0.2s ease"
              _motionReduce={{ transition: 'none' }}
            />
          </Box>
        );
      })}
    </HStack>
  );
}
