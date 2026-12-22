import { useId, type ReactNode } from 'react';
import { FaSort, FaSortDown, FaSortUp } from 'react-icons/fa6';
import { HStack, Stack, styled } from 'styled-system/jsx';
import { Table } from '~/components/ui/table';

export function LabeledField({
  label,
  children
}: {
  label: string;
  children: (id: string) => ReactNode;
}) {
  const id = `field-${useId()}`;
  return (
    <Stack gap="1.5" minW="0">
      <styled.label htmlFor={id} fontSize="sm" fontWeight="semibold">
        {label}
      </styled.label>
      {children(id)}
    </Stack>
  );
}

export function SortHeader({
  label,
  direction,
  onClick,
  w
}: {
  label: string;
  direction?: 1 | -1;
  onClick: () => void;
  w?: string;
}) {
  return (
    <Table.Header
      aria-sort={direction ? (direction === 1 ? 'ascending' : 'descending') : 'none'}
      w={w}
    >
      <styled.button
        type="button"
        onClick={onClick}
        cursor="pointer"
        display="inline-flex"
        gap="1"
        alignItems="center"
        minH="9"
        color={direction ? 'accent.text' : 'inherit'}
        fontWeight="inherit"
        whiteSpace="nowrap"
      >
        {label}
        {direction === 1 ? (
          <FaSortUp aria-hidden="true" />
        ) : direction === -1 ? (
          <FaSortDown aria-hidden="true" />
        ) : (
          <FaSort aria-hidden="true" />
        )}
      </styled.button>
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
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            cursor="pointer"
            borderColor="board.border"
            borderLeftWidth={index === 0 ? '0' : '1px'}
            minH="9"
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
  single
}: {
  options: { value: string; label: string; on: boolean }[];
  onToggle: (value: string) => void;
  single?: boolean;
}) {
  return (
    <HStack
      gap="0"
      borderColor="board.border"
      borderRadius="lg"
      borderWidth="1px"
      w="fit-content"
      overflow="hidden"
    >
      {options.map((option, index) => (
        <styled.button
          key={option.value}
          type="button"
          aria-pressed={option.on}
          onClick={() => {
            if (single && option.on) return;
            onToggle(option.value);
          }}
          cursor="pointer"
          borderColor="board.border"
          borderLeftWidth={index === 0 ? '0' : '1px'}
          minH="9"
          px="3"
          color={option.on ? 'accent.fg' : 'fg.muted'}
          fontSize="xs"
          fontWeight="bold"
          bgColor={option.on ? 'accent.default' : 'bg.default'}
          transition="background-color 0.12s, color 0.12s"
          _hover={option.on ? undefined : { bgColor: 'bg.muted' }}
        >
          {option.label}
        </styled.button>
      ))}
    </HStack>
  );
}
