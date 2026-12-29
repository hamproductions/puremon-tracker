import { Box, styled } from 'styled-system/jsx';
import type { EventScope } from './events';

const SCOPES: { scope: EventScope; label: string }[] = [
  { scope: 'all', label: 'すべて' },
  { scope: 'live', label: 'ライブ' },
  { scope: 'other', label: 'ライブ以外' }
];

export function EventScopePicker({
  scope,
  onChange
}: {
  scope: EventScope;
  onChange: (scope: EventScope) => void;
}) {
  return (
    <Box
      role="group"
      aria-label="表示する予定"
      display="grid"
      gap="1"
      gridTemplateColumns="repeat(3, minmax(0, 1fr))"
      borderRadius="lg"
      maxW={{ md: 'sm' }}
      p="1"
      bgColor="bg.muted"
    >
      {SCOPES.map((item) => {
        const active = item.scope === scope;
        return (
          <styled.button
            key={item.scope}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.scope)}
            cursor="pointer"
            borderRadius="md"
            minH="11"
            color={active ? 'accent.text' : 'fg.muted'}
            fontSize="sm"
            fontWeight={active ? 'bold' : 'medium'}
            bgColor={active ? 'board.panelSolid' : 'transparent'}
            whiteSpace="nowrap"
            _hover={{ color: 'fg.default' }}
          >
            {item.label}
          </styled.button>
        );
      })}
    </Box>
  );
}
