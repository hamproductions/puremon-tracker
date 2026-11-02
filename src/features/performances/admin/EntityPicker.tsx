import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { FaXmark } from 'react-icons/fa6';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';

export interface EntityOption {
  id: string;
  label: string;
  detail?: string;
  disabled?: boolean;
}

interface EntityPickerProps {
  label: string;
  options: EntityOption[];
  values: string[];
  onChange: (values: string[]) => void;
  multiple?: boolean;
  placeholder?: string;
  emptyLabel?: string;
  clearable?: boolean;
}

export function EntityPicker({
  label,
  options,
  values,
  onChange,
  multiple = false,
  placeholder = '名前・読み・別名で検索',
  emptyLabel = '候補が見つかりません',
  clearable = true
}: EntityPickerProps) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const optionById = useMemo(
    () => new Map(options.map((option) => [option.id, option])),
    [options]
  );
  const selected = values
    .map((value) => optionById.get(value))
    .filter((option): option is EntityOption => Boolean(option));
  const selectedIds = new Set(values);
  const filtered = options
    .filter((option) => {
      const value = `${option.label} ${option.detail ?? ''}`.normalize('NFKC').toLocaleLowerCase();
      return (
        value.includes(query.normalize('NFKC').toLocaleLowerCase()) &&
        !selectedIds.has(option.id) &&
        !option.disabled
      );
    })
    .slice(0, 12);
  const selectedLabel = selected[0]?.label ?? '';
  const inputValue = multiple || open || query ? query : selectedLabel;
  const activeOptionId = open && filtered[active] ? `${id}-option-${active}` : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    const option = document.getElementById(activeOptionId);
    const list = option?.parentElement;
    if (!option || !list) return;
    const optionRect = option.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (optionRect.top < listRect.top) list.scrollTop += optionRect.top - listRect.top;
    else if (optionRect.bottom > listRect.bottom)
      list.scrollTop += optionRect.bottom - listRect.bottom;
  }, [activeOptionId]);

  function choose(option: EntityOption) {
    if (option.disabled) return;
    if (multiple) onChange([...values, option.id]);
    else onChange([option.id]);
    setQuery('');
    setActive(-1);
    setOpen(false);
  }

  function remove(optionId: string) {
    onChange(values.filter((value) => value !== optionId));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) setOpen(true);
      setActive((current) => {
        if (filtered.length === 0) return -1;
        if (event.key === 'ArrowDown') return (current + 1) % filtered.length;
        if (current < 0) return filtered.length - 1;
        return (current - 1 + filtered.length) % filtered.length;
      });
      return;
    }
    if (event.key === 'Enter' && open && filtered[active]) {
      event.preventDefault();
      choose(filtered[active]);
      return;
    }
  }

  return (
    <Stack gap="1.5" minW="0">
      <styled.label htmlFor={id} fontSize="sm" fontWeight="semibold">
        {label}
      </styled.label>
      {multiple && selected.length > 0 ? (
        <HStack gap="1.5" flexWrap="wrap">
          {selected.map((option) => (
            <HStack
              key={option.id}
              gap="1"
              borderColor="board.border"
              borderRadius="full"
              borderWidth="1px"
              minW="0"
              maxW="full"
              py="1"
              px="2.5"
              bgColor="board.tile"
            >
              <Text minW="0" fontSize="xs" overflowWrap="anywhere">
                {option.label}
              </Text>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                aria-label={`${option.label}を解除`}
                onClick={() => remove(option.id)}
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
      <Box
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setOpen(false);
            setActive(-1);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            setActive(-1);
          }
        }}
        position="relative"
      >
        <Input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-activedescendant={activeOptionId}
          value={inputValue}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => {
            setOpen(true);
            if (!query && selected.length > 0) setQuery('');
          }}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          pr={!multiple && clearable && selected.length > 0 ? '10' : undefined}
        />
        {!multiple && clearable && selected.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={`${label}を解除`}
            onClick={() => {
              remove(selected[0].id);
              setQuery('');
            }}
            position="absolute"
            top="1"
            right="1"
            minW="8"
            h="8"
            p="0"
          >
            <FaXmark aria-hidden="true" />
          </Button>
        ) : null}
        {open ? (
          <Box
            id={`${id}-listbox`}
            role="listbox"
            aria-label={`${label}候補`}
            zIndex="20"
            position="absolute"
            top="calc(100% + 0.25rem)"
            left="0"
            right="0"
            borderColor="board.border"
            borderRadius="lg"
            borderWidth="1px"
            maxH="64"
            p="1"
            bgColor="board.panelSolid"
            boxShadow="lg"
            overflowY="auto"
          >
            {filtered.length > 0 ? (
              filtered.map((option, index) => (
                <styled.button
                  key={option.id}
                  id={`${id}-option-${index}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === active}
                  disabled={option.disabled}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(option)}
                  display="block"
                  borderRadius="md"
                  w="full"
                  py="2"
                  px="3"
                  color="fg.default"
                  textAlign="left"
                  bgColor={index === active ? 'accent.subtle' : 'transparent'}
                  _hover={{ bgColor: 'bg.muted' }}
                >
                  <Stack gap="0.5">
                    <Text fontSize="sm" fontWeight="semibold" overflowWrap="anywhere">
                      {option.label}
                    </Text>
                    {option.detail ? (
                      <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
                        {option.detail}
                      </Text>
                    ) : null}
                  </Stack>
                </styled.button>
              ))
            ) : (
              <Text py="2" px="3" color="fg.muted" fontSize="sm">
                {options.length === 0 ? '候補データがありません' : emptyLabel}
              </Text>
            )}
          </Box>
        ) : null}
      </Box>
    </Stack>
  );
}
