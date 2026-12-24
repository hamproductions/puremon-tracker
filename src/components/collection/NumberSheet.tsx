import type { KeyboardEvent, ReactNode } from 'react';
import { Box, Grid, Stack, styled } from 'styled-system/jsx';
import type { Bromide, OwnershipMap } from '~/types';
import { readableText } from '~/utils/color';
import { bromideCount, slotLabel } from '~/utils/stats';
import { GROUP_COLOR } from './MemberBar';
import { ownedCount, splitByOwnership, type CardSection, type SizeCards } from './sections';

export interface CardActions {
  ownership: OwnershipMap;
  grouping: OwnershipMap;
  missingOnly: boolean;
  selectedId: string | null;
  onTap: (bromide: Bromide, target: HTMLElement) => void;
  onCount: (bromide: Bromide, count: number) => void;
}

function columnSpan(text: string) {
  if (/^\d+$/.test(text) || text.length <= 2) return undefined;
  return text.length <= 6 ? 'span 2' : '1 / -1';
}

export function cardName(section: CardSection, bromide: Bromide) {
  return [section.title, bromide.size, slotLabel(bromide)].filter(Boolean).join(' ');
}

function CellGroup({
  size,
  text,
  children
}: {
  size: string | null;
  text: string;
  children: ReactNode;
}) {
  return (
    <Grid gap="2" gridTemplateColumns="3rem minmax(0, 1fr)">
      <Box
        pt={size ? '1' : '3'}
        color="fg.muted"
        fontSize="xs"
        fontVariantNumeric="tabular-nums"
        lineHeight="1.4"
        overflowWrap="anywhere"
      >
        {size ? (
          <styled.span display="block" color="fg.default" fontSize="sm" fontWeight="bold">
            {size}
          </styled.span>
        ) : null}
        {text}
      </Box>
      <Grid gap="1.5" gridTemplateColumns="repeat(auto-fill, minmax(3.125rem, 1fr))">
        {children}
      </Grid>
    </Grid>
  );
}

function NumberCell({
  section,
  bromide,
  count,
  selected,
  onTap,
  onCount
}: {
  section: CardSection;
  bromide: Bromide;
  count: number;
  selected: boolean;
  onTap: CardActions['onTap'];
  onCount: CardActions['onCount'];
}) {
  const text = bromide.label ?? bromide.type ?? String(bromide.no);
  const color = section.member?.color;
  const owned = count > 0;
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === '+') onCount(bromide, count + 1);
    else if (event.key === '-') onCount(bromide, Math.max(0, count - 1));
  };
  return (
    <styled.button
      type="button"
      aria-label={`${cardName(section, bromide)}・${owned ? `所持${count}枚` : '未所持'}`}
      aria-current={selected || undefined}
      onClick={(event) => onTap(bromide, event.currentTarget)}
      onKeyDown={handleKey}
      style={{
        gridColumn: columnSpan(text),
        ...(owned
          ? {
              backgroundColor: color ?? GROUP_COLOR,
              borderColor: color ?? GROUP_COLOR,
              color: color ? readableText(color) : undefined
            }
          : {})
      }}
      cursor="pointer"
      display="flex"
      gap="1"
      justifyContent="center"
      alignItems="baseline"
      outline={selected ? '2px solid' : undefined}
      borderColor="board.control"
      outlineOffset="2px"
      borderRadius="md"
      borderWidth="1px"
      minW="0"
      minH="11"
      py="2.5"
      px="1"
      outlineColor="fg.default"
      color={owned ? 'accent.fg' : 'fg.default'}
      fontSize="md"
      fontWeight={owned ? 'bold' : 'medium'}
      fontVariantNumeric="tabular-nums"
      lineHeight="1.25"
      bgColor="board.panelSolid"
      scrollMarginBottom="10rem"
      _focusVisible={{
        outline: '2px solid',
        outlineColor: 'accent.default',
        outlineOffset: '2px'
      }}
      _active={{ transform: 'scale(0.94)' }}
      _hover={owned ? { filter: 'brightness(0.94)' } : { bgColor: 'accent.subtle' }}
    >
      <styled.span minW="0" overflowWrap="anywhere">
        {text}
      </styled.span>
      {count > 1 ? (
        <styled.span flexShrink="0" fontSize="xs">
          ×{count}
        </styled.span>
      ) : null}
    </styled.button>
  );
}

function SizeRow({
  section,
  group,
  showSize,
  ownership,
  grouping,
  missingOnly,
  selectedId,
  onTap,
  onCount
}: CardActions & { section: CardSection; group: SizeCards; showSize: boolean }) {
  const { missing, owned } = splitByOwnership(group.cards, grouping, missingOnly);
  if (missing.length + owned.length === 0) return null;
  const size = showSize ? group.size : null;
  const have = ownedCount(group.cards, ownership);
  const cells = (cards: Bromide[]) =>
    cards.map((bromide) => (
      <NumberCell
        key={bromide.id}
        section={section}
        bromide={bromide}
        count={bromideCount(ownership, bromide)}
        selected={selectedId === bromide.id}
        onTap={onTap}
        onCount={onCount}
      />
    ));
  return (
    <Stack role="group" aria-label={[section.title, size].filter(Boolean).join(' ')} gap="2">
      {missing.length > 0 ? (
        <CellGroup size={size} text={`不足${group.cards.length - have}`}>
          {cells(missing)}
        </CellGroup>
      ) : null}
      {owned.length > 0 ? (
        <CellGroup size={missing.length > 0 ? null : size} text={`所持${have}`}>
          {cells(owned)}
        </CellGroup>
      ) : null}
    </Stack>
  );
}

export function NumberSheet({ section, ...actions }: CardActions & { section: CardSection }) {
  return (
    <Stack gap="4">
      {section.sizes.map((group) => (
        <SizeRow
          key={group.size ?? 'one'}
          section={section}
          group={group}
          showSize={section.sizes.length > 1}
          {...actions}
        />
      ))}
    </Stack>
  );
}
