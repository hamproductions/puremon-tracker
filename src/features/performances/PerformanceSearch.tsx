import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { FaMagnifyingGlass } from 'react-icons/fa6';
import { Box, Stack, styled } from 'styled-system/jsx';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import { normalizePerformanceSearch } from './format';

export interface PerformanceSearchOption {
  value: string;
  label: string;
  detail?: string;
  searchText: string;
}

interface PerformanceSearchProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: PerformanceSearchOption[];
  placeholder: string;
  ariaLabel?: string;
}

export function PerformanceSearch({
  label,
  value,
  onChange,
  options,
  placeholder,
  ariaLabel
}: PerformanceSearchProps) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = useMemo(() => {
    const query = normalizePerformanceSearch(value);
    if (!query) return [];
    const unique = new Map<string, PerformanceSearchOption>();
    for (const option of options) {
      const normalizedValue = normalizePerformanceSearch(option.value);
      if (
        normalizedValue &&
        normalizePerformanceSearch(option.searchText).includes(query) &&
        !unique.has(normalizedValue)
      ) {
        unique.set(normalizedValue, option);
      }
      if (unique.size === 12) break;
    }
    return [...unique.values()];
  }, [options, value]);
  const activeOptionId = open && matches[active] ? `${id}-option-${active}` : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    const option = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!option || !listRef.current) return;
    const optionRect = option.getBoundingClientRect();
    const listRect = listRef.current.getBoundingClientRect();
    if (optionRect.top < listRect.top) listRef.current.scrollTop += optionRect.top - listRect.top;
    else if (optionRect.bottom > listRect.bottom)
      listRef.current.scrollTop += optionRect.bottom - listRect.bottom;
  }, [active, activeOptionId]);

  function choose(option: PerformanceSearchOption) {
    onChange(option.value);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.key === 'Process') return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (matches.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((current) => {
        if (event.key === 'ArrowDown') return (current + 1) % matches.length;
        return current < 0 ? matches.length - 1 : (current - 1 + matches.length) % matches.length;
      });
      return;
    }
    if (event.key === 'Enter' && open && matches[active]) {
      event.preventDefault();
      choose(matches[active]);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <Stack gap="1" minW="0">
      <styled.label htmlFor={id} color="fg.muted" fontSize="xs" fontWeight="semibold">
        {label}
      </styled.label>
      <Box
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setOpen(false);
            setActive(-1);
          }
        }}
        position="relative"
      >
        <Box
          aria-hidden="true"
          zIndex="1"
          position="absolute"
          top="50%"
          left="3"
          transform="translateY(-50%)"
          color="fg.muted"
          pointerEvents="none"
        >
          <FaMagnifyingGlass size={14} />
        </Box>
        <Input
          id={id}
          type="search"
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={open && matches.length > 0}
          aria-controls={`${id}-listbox`}
          aria-activedescendant={activeOptionId}
          value={value}
          onChange={(event) => {
            onChange(event.currentTarget.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            if (matches.length > 0) setOpen(true);
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          pl="10"
        />
        {open && matches.length > 0 ? (
          <Box
            ref={listRef}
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
            maxH="56"
            p="1"
            bgColor="board.panelSolid"
            boxShadow="lg"
            overscrollBehavior="contain"
            overflowY="auto"
          >
            {matches.map((option, index) => (
              <styled.div
                key={option.value}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={index === active}
                data-index={index}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(option)}
                cursor="pointer"
                display="flex"
                flexDirection="column"
                justifyContent="center"
                borderRadius="md"
                minH="11"
                py="1.5"
                px="3"
                color="fg.default"
                bgColor={index === active ? 'accent.subtle' : 'transparent'}
                _hover={{ bgColor: 'bg.muted' }}
              >
                <Text fontSize="sm" fontWeight="semibold" overflowWrap="anywhere">
                  {option.label}
                </Text>
                {option.detail ? (
                  <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
                    {option.detail}
                  </Text>
                ) : null}
              </styled.div>
            ))}
          </Box>
        ) : null}
      </Box>
    </Stack>
  );
}
