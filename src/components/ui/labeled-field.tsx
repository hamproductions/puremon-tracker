import { useId, type ReactNode } from 'react';
import { Stack, styled } from 'styled-system/jsx';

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
