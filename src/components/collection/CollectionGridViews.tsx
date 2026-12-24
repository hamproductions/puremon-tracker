import { FaPlus } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { BromideTile } from '~/components/bromide/BromideTile';
import { Panel } from '~/components/ui/panel';
import { Text } from '~/components/ui/text';
import type { Bromide } from '~/types';
import { bromideCount, slotLabel, type MemberGrid } from '~/utils/stats';
import { GROUP_COLOR } from './MemberBar';
import type { CardActions } from './NumberSheet';
import { OwnershipCounts } from './OwnershipCounts';
import { splitByOwnership, type CardSection } from './sections';

export interface PhotoActions extends CardActions {
  gridCellMin: number;
  adminEdit: boolean;
  imageEdit: boolean;
  canPickImage: boolean;
  pickImage: (bromide: Bromide, file: File) => void | Promise<void>;
  removeImage: (bromide: Bromide) => void;
  onEditItem?: (bromide: Bromide) => void;
  onRemoveItem?: (bromide: Bromide) => void;
}

function PhotoTile({
  bromide,
  member,
  size,
  label,
  ownership,
  selectedId,
  onTap,
  onCount,
  adminEdit,
  imageEdit,
  canPickImage,
  pickImage,
  removeImage,
  onEditItem,
  onRemoveItem
}: PhotoActions & {
  bromide: Bromide;
  member: CardSection['member'];
  size: 'sm' | 'md';
  label?: string;
}) {
  return (
    <BromideTile
      bromide={bromide}
      member={member}
      count={bromideCount(ownership, bromide)}
      selected={selectedId === bromide.id}
      onTap={() => onTap(bromide)}
      onCount={(count) => onCount(bromide, count)}
      label={label}
      size={size}
      adminEdit={adminEdit}
      imageEdit={imageEdit}
      onPickImage={canPickImage ? (file) => pickImage(bromide, file) : undefined}
      onRemoveImage={() => removeImage(bromide)}
      onEditMember={onEditItem ? () => onEditItem(bromide) : undefined}
      onRemoveCard={onRemoveItem ? () => onRemoveItem(bromide) : undefined}
    />
  );
}

export function PhotoSheet({ section, ...actions }: PhotoActions & { section: CardSection }) {
  const { grouping, ownership, missingOnly, adminEdit, gridCellMin } = actions;
  return section.sizes.map((group) => {
    const { missing, owned } = splitByOwnership(
      group.cards,
      grouping,
      ownership,
      missingOnly && !adminEdit
    );
    if (missing.length + owned.length === 0) return null;
    return (
      <Stack key={group.size ?? 'one'} gap="4">
        <OwnershipCounts
          size={section.sizes.length > 1 ? group.size : null}
          cards={group.cards}
          ownership={ownership}
          inline
          color={section.member?.color ?? GROUP_COLOR}
        />
        {[missing, owned]
          .filter((cards) => cards.length > 0)
          .map((cards) => (
            <Grid
              key={cards === missing ? 'missing' : 'owned'}
              style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${gridCellMin}px, 1fr))` }}
              gap="2.5"
            >
              {cards.map((bromide) => (
                <PhotoTile
                  key={bromide.id}
                  bromide={bromide}
                  member={section.member}
                  size="md"
                  label={slotLabel(bromide)}
                  {...actions}
                />
              ))}
            </Grid>
          ))}
      </Stack>
    );
  });
}

function HeadCell({ color, name, column }: { color?: string; name?: string; column: number }) {
  return (
    <HStack
      style={{ gridRow: '1', gridColumn: String(column) }}
      zIndex={column === 1 ? '1' : undefined}
      position={column === 1 ? 'sticky' : undefined}
      left="0"
      gap="1.5"
      justifyContent="center"
      borderColor="board.border"
      borderBottomWidth="1px"
      minH="11"
      px="1.5"
      bgColor="board.panelSolid"
    >
      {color ? (
        <Box
          style={{ backgroundColor: color }}
          flexShrink="0"
          borderRadius="full"
          w="2.5"
          h="2.5"
        />
      ) : null}
      <Text minW="0" fontSize="xs" fontWeight="bold" truncate>
        {name}
      </Text>
    </HStack>
  );
}

export function PhotoTable({ grid, ...actions }: PhotoActions & { grid: MemberGrid }) {
  const { grouping, ownership, missingOnly, adminEdit, gridCellMin } = actions;
  const cards = grid.numbers.flatMap((no) =>
    grid.members.flatMap((member) => grid.cell(member.id, no) ?? [])
  );
  const { missing, owned } = splitByOwnership(
    cards,
    grouping,
    ownership,
    missingOnly && !adminEdit
  );
  if (missing.length + owned.length === 0) return null;
  const rows = [missing, owned].flatMap((group, groupIndex) => {
    const ids = new Set(group.map((card) => card.id));
    return grid.numbers
      .map((no) => ({ no, cards: grid.members.map((member) => grid.cell(member.id, no)) }))
      .map((row) => ({
        ...row,
        cards: row.cards.map((card) => (card && ids.has(card.id) ? card : undefined))
      }))
      .filter((row) => row.cards.some(Boolean))
      .map((row, index) => ({
        ...row,
        key: `${groupIndex}-${row.no}`,
        startsGroup: groupIndex === 1 && index === 0 && missing.length > 0
      }));
  });
  return (
    <Panel display="flex" gap="2" flexDirection="column">
      <OwnershipCounts
        size={grid.hasSizes ? grid.size : null}
        cards={cards}
        ownership={ownership}
        inline
        color={GROUP_COLOR}
      />
      <Box overflowX="auto">
        <Box
          style={{
            gridTemplateColumns: `44px repeat(${grid.members.length}, minmax(${gridCellMin + 12}px, 1fr))`
          }}
          display="grid"
          minW="fit-content"
        >
          <HeadCell column={1} />
          {grid.members.map((member, index) => (
            <HeadCell key={member.id} name={member.name} column={index + 2} color={member.color} />
          ))}
          {rows.map((row, rowIndex) => {
            const line = String(rowIndex + 2);
            const pt = row.startsGroup ? '6' : '1.5';
            return [
              <Text
                key={row.key}
                style={{ gridRow: line, gridColumn: '1' }}
                display="flex"
                zIndex="1"
                position="sticky"
                left="0"
                justifyContent="center"
                alignItems="center"
                fontWeight="bold"
                bgColor="board.panelSolid"
              >
                {row.no}
              </Text>,
              ...row.cards.map((bromide, index) => (
                <Box
                  key={`${row.key}-${grid.members[index].id}`}
                  style={{ gridRow: line, gridColumn: String(index + 2) }}
                  px="1.5"
                  pt={pt}
                  pb="1.5"
                >
                  {bromide ? (
                    <PhotoTile
                      bromide={bromide}
                      member={grid.members[index]}
                      size="sm"
                      {...actions}
                    />
                  ) : null}
                </Box>
              ))
            ];
          })}
        </Box>
      </Box>
    </Panel>
  );
}

export function AddCardButton({ onClick }: { onClick: () => void }) {
  return (
    <styled.button
      type="button"
      onClick={onClick}
      cursor="pointer"
      display="flex"
      gap="2"
      justifyContent="center"
      alignItems="center"
      borderColor="board.control"
      borderRadius="lg"
      borderWidth="1px"
      minH="14"
      color="fg.default"
      fontSize="sm"
      fontWeight="bold"
      bgColor="board.panelSolid"
      borderStyle="dashed"
      _hover={{ borderColor: 'accent.default', color: 'accent.text' }}
    >
      <FaPlus size={14} />
      カードを追加
    </styled.button>
  );
}
