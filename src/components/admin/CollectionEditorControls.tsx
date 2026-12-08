import { HStack, styled } from 'styled-system/jsx';
import { Table } from '~/components/ui/table';
import { Text } from '~/components/ui/text';

export function FieldLabel({ children }: { children: string }) {
  return (
    <Text as="label" color="fg.muted" fontSize="xs" fontWeight="bold">
      {children}
    </Text>
  );
}

export function SortHeader({
  label,
  active,
  onClick,
  w
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  w?: string;
}) {
  return (
    <Table.Header onClick={onClick} cursor="pointer" w={w} userSelect="none">
      <HStack gap="1" alignItems="center">
        <styled.span>{label}</styled.span>
        <styled.span color={active ? 'accent.text' : 'fg.subtle'} fontSize="2xs">
          ▲▼
        </styled.span>
      </HStack>
    </Table.Header>
  );
}

export function Segment<T extends string>({
  options,
  value,
  onChange
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <HStack
      gap="0"
      borderColor="board.border"
      borderRadius="lg"
      borderWidth="1px"
      overflow="hidden"
    >
      {options.map((option, index) => {
        const on = value === option.value;
        return (
          <styled.button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            cursor="pointer"
            borderColor="board.border"
            borderLeftWidth={index === 0 ? '0' : '1px'}
            py="1.5"
            px="3"
            color={on ? 'accent.fg' : 'fg.muted'}
            fontSize="xs"
            fontWeight="bold"
            bgColor={on ? 'accent.default' : 'bg.default'}
            transition="background-color 0.12s, color 0.12s"
            _hover={on ? undefined : { bgColor: 'bg.muted' }}
          >
            {option.label}
          </styled.button>
        );
      })}
    </HStack>
  );
}

export function Toggle({
  options,
  onToggle,
  orientation,
  single
}: {
  options: { value: string; label: string; on: boolean }[];
  onToggle: (value: string) => void;
  orientation?: boolean;
  single?: boolean;
}) {
  return (
    <HStack
      gap="0"
      borderColor="board.border"
      borderRadius="md"
      borderWidth="1px"
      w="fit-content"
      overflow="hidden"
    >
      {options.map((option, index) => (
        <styled.button
          key={option.value}
          type="button"
          onClick={() => {
            if (single && option.on) return;
            onToggle(option.value);
          }}
          cursor="pointer"
          borderColor="board.border"
          borderLeftWidth={index === 0 ? '0' : '1px'}
          py="1"
          px="2.5"
          color={option.on ? (orientation ? 'accent.text' : 'fg.default') : 'fg.subtle'}
          fontSize="xs"
          fontWeight="bold"
          bgColor={option.on ? (orientation ? 'accent.subtle' : 'bg.muted') : 'bg.default'}
          transition="background-color 0.12s, color 0.12s"
          _hover={option.on ? undefined : { bgColor: 'bg.muted' }}
        >
          {option.label}
        </styled.button>
      ))}
    </HStack>
  );
}
