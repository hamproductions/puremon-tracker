import { HStack, Stack, styled } from 'styled-system/jsx';
import { FilterChip } from '~/components/ui/filter-chip';
import { Text } from '~/components/ui/text';

const PHOTO_WIDTHS = [
  { label: '小', value: 84 },
  { label: '中', value: 116 },
  { label: '大', value: 156 }
];

function Segments<T extends string | number>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: T;
  options: { label: string; value: T }[];
  onChange: (value: T) => void;
}) {
  return (
    <HStack
      role="group"
      aria-label={label}
      gap="0"
      flexShrink="0"
      borderColor="board.control"
      borderRadius="lg"
      borderWidth="1px"
      bgColor="board.panelSolid"
      overflow="hidden"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <styled.button
            key={option.label}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            cursor="pointer"
            minW="12"
            minH="11"
            px="3"
            color={active ? 'accent.fg' : 'fg.default'}
            fontSize="sm"
            fontWeight={active ? 'bold' : 'medium'}
            bgColor={active ? 'accent.default' : 'transparent'}
            _focusVisible={{ outlineOffset: '-3px' }}
            _hover={active ? undefined : { bgColor: 'accent.subtle' }}
          >
            {option.label}
          </styled.button>
        );
      })}
    </HStack>
  );
}

export function CollectionToolbar({
  photos,
  onPhotosChange,
  missingOnly,
  onMissingOnlyChange,
  oshiOnly,
  onOshiOnlyChange,
  byMember,
  onByMemberChange,
  gridCellMin,
  onGridCellMinChange
}: {
  photos: boolean;
  onPhotosChange: (photos: boolean) => void;
  missingOnly: boolean;
  onMissingOnlyChange: (missingOnly: boolean) => void;
  oshiOnly: boolean;
  onOshiOnlyChange?: (oshiOnly: boolean) => void;
  byMember: boolean;
  onByMemberChange?: (byMember: boolean) => void;
  gridCellMin: number;
  onGridCellMinChange: (gridCellMin: number) => void;
}) {
  return (
    <Stack gap="2">
      <HStack gap="2" flexWrap="wrap">
        <Segments
          label="表示"
          value={photos ? 'photo' : 'number'}
          options={[
            { label: '番号', value: 'number' },
            { label: '写真', value: 'photo' }
          ]}
          onChange={(value) => onPhotosChange(value === 'photo')}
        />
        <FilterChip active={missingOnly} onClick={() => onMissingOnlyChange(!missingOnly)}>
          不足だけ
        </FilterChip>
        {onOshiOnlyChange ? (
          <FilterChip active={oshiOnly} onClick={() => onOshiOnlyChange(!oshiOnly)}>
            推しだけ
          </FilterChip>
        ) : null}
      </HStack>
      {photos ? (
        <HStack gap="3" flexWrap="wrap">
          <Segments
            label="写真の大きさ"
            value={gridCellMin}
            options={PHOTO_WIDTHS}
            onChange={onGridCellMinChange}
          />
          <styled.input
            type="range"
            min={72}
            max={200}
            step={4}
            value={gridCellMin}
            onChange={(event) => onGridCellMinChange(Number(event.target.value))}
            aria-label="写真の大きさ"
            cursor="pointer"
            w="32"
            h="11"
            accentColor="accent.default"
          />
          <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
            {gridCellMin}px
          </Text>
          {onByMemberChange ? (
            <Segments
              label="並べ方"
              value={byMember ? 'member' : 'table'}
              options={[
                { label: '表', value: 'table' },
                { label: 'メンバー別', value: 'member' }
              ]}
              onChange={(value) => onByMemberChange(value === 'member')}
            />
          ) : null}
        </HStack>
      ) : null}
    </Stack>
  );
}
