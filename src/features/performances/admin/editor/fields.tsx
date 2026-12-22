import { useId, useState, type ReactNode } from 'react';
import { FaChevronDown, FaPlus, FaXmark } from 'react-icons/fa6';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';

function Field({
  label,
  id,
  children,
  help
}: {
  label: string;
  id: string;
  children: ReactNode;
  help?: string;
}) {
  return (
    <Stack gap="1.5" minW="0">
      <styled.label htmlFor={id} fontSize="sm" fontWeight="semibold">
        {label}
      </styled.label>
      {children}
      {help ? (
        <Text color="fg.muted" fontSize="xs">
          {help}
        </Text>
      ) : null}
    </Stack>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  primaryEditorFocus,
  help,
  step,
  min
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  primaryEditorFocus?: boolean;
  help?: string;
  step?: string;
  min?: string;
}) {
  const id = `field-${useId()}`;
  return (
    <Field label={label} id={id} help={help}>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder={placeholder}
        data-primary-editor-focus={primaryEditorFocus ? 'true' : undefined}
        step={step}
        min={min}
        autoComplete="off"
        scrollMarginTop="40"
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  help
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  help?: string;
}) {
  const id = `field-${useId()}`;
  return (
    <Field label={label} id={id} help={help}>
      <styled.textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder={placeholder}
        rows={rows}
        borderColor="border.default"
        borderRadius="l2"
        borderWidth="1px"
        w="full"
        minW="0"
        py="2.5"
        px="3"
        color="fg.default"
        fontSize="sm"
        bgColor="bg.default"
        resize="vertical"
        _placeholder={{ color: 'fg.muted' }}
      />
    </Field>
  );
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export function CompactSelect<T extends string>({
  value,
  onChange,
  options,
  ...rest
}: {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  id?: string;
  'aria-label'?: string;
}) {
  return (
    <Box position="relative" minW="0">
      <styled.select
        {...rest}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as T)}
        appearance="none"
        borderColor="border.default"
        borderRadius="l2"
        borderWidth="1px"
        w="full"
        minW="0"
        h="10"
        pl="3"
        pr="8"
        color="fg.default"
        fontSize="sm"
        textOverflow="ellipsis"
        bgColor="bg.default"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </styled.select>
      <Box
        aria-hidden="true"
        position="absolute"
        top="50%"
        right="3"
        transform="translateY(-50%)"
        color="fg.muted"
        pointerEvents="none"
      >
        <FaChevronDown size={11} />
      </Box>
    </Box>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
  help
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  help?: string;
}) {
  const id = `field-${useId()}`;
  return (
    <Field label={label} id={id} help={help}>
      <CompactSelect id={id} value={value} onChange={onChange} options={options} />
    </Field>
  );
}

export function StringListField({
  label,
  values,
  onChange,
  placeholder
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
}) {
  const id = `field-${useId()}`;
  const [value, setValue] = useState('');
  function addValue() {
    const next = value.trim();
    if (!next || values.includes(next)) return;
    onChange([...values, next]);
    setValue('');
  }
  return (
    <Field label={label} id={id}>
      <HStack gap="2">
        <Input
          id={id}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              addValue();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={addValue} disabled={!value.trim()}>
          <FaPlus />
          追加
        </Button>
      </HStack>
      {values.length > 0 ? (
        <HStack gap="1.5" flexWrap="wrap">
          {values.map((item) => (
            <HStack
              key={item}
              gap="1"
              borderColor="board.border"
              borderRadius="full"
              borderWidth="1px"
              py="1"
              px="2.5"
              bgColor="board.tile"
            >
              <Text fontSize="xs">{item}</Text>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={`${item}を削除`}
                onClick={() => onChange(values.filter((candidate) => candidate !== item))}
                minW="6"
                h="6"
                p="0"
              >
                <FaXmark aria-hidden="true" />
              </Button>
            </HStack>
          ))}
        </HStack>
      ) : null}
    </Field>
  );
}
