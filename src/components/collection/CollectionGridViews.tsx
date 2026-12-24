import { FaPlus } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { BromideTile } from '~/components/bromide/BromideTile';
import { Text } from '~/components/ui/text';
import type { Bromide } from '~/types';
import { DEFAULT_BROMIDE_ASPECT, bromideAspectRatio } from '~/utils/aspect';
import { bromideCount, slotLabel, type MemberGrid } from '~/utils/stats';
import type { CardActions } from './NumberSheet';
import { ownedCount, splitByOwnership, type CardSection } from './sections';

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
      onTap={(target) => onTap(bromide, target)}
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
    const { missing, owned } = splitByOwnership(group.cards, grouping, missingOnly && !adminEdit);
    const have = ownedCount(group.cards, ownership);
    const size = section.sizes.length > 1 ? group.size : null;
    const block = (text: string, cards: Bromide[]) =>
      cards.length > 0 ? (
        <Stack gap="2">
          <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
            {size ? (
              <styled.span mr="2" color="fg.default" fontWeight="bold">
                {size}
              </styled.span>
            ) : null}
            {text}
          </Text>
          <Grid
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
        </Stack>
      ) : null;
    return (
      <Stack key={group.size ?? 'one'} gap="3">
        {block(`不足${group.cards.length - have}`, missing)}
        {block(`所持${have}`, owned)}
      </Stack>
    );
  });
}

function HeadCell({ color, name, column }: { color?: string; name?: string; column: number }) {
  return (
    <HStack
      style={{ gridRow: '1', gridColumn: String(column) }}
      gap="1.5"
      justifyContent="center"
      borderColor="board.border"
      borderBottomWidth="1px"
      minH="11"
      px="1.5"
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
  const { grouping, ownership, missingOnly, gridCellMin } = actions;
  const cards = grid.numbers.flatMap((no) =>
    grid.members.flatMap((member) => grid.cell(member.id, no) ?? [])
  );
  const { missing, owned } = splitByOwnership(cards, grouping, missingOnly);
  const have = ownedCount(cards, ownership);
  const groups = [
    { text: `不足${cards.length - have}`, ids: new Set(missing.map((card) => card.id)) },
    { text: `所持${have}`, ids: new Set(owned.map((card) => card.id)) }
  ].filter((group) => group.ids.size > 0);
  let row = 1;
  return (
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
        {groups.map((group) => {
          row += 1;
          const headingRow = row;
          const numbers = grid.numbers.filter((no) =>
            grid.members.some((member) => group.ids.has(grid.cell(member.id, no)?.id ?? ''))
          );
          return [
            <Text
              key={group.text}
              style={{ gridRow: String(headingRow), gridColumn: '1 / -1' }}
              pt="3"
              color="fg.muted"
              fontSize="xs"
              fontVariantNumeric="tabular-nums"
            >
              {group.text}
            </Text>,
            ...numbers.flatMap((no) => {
              row += 1;
              const line = String(row);
              return [
                <Text
                  key={`${group.text}-${no}`}
                  style={{ gridRow: line, gridColumn: '1' }}
                  alignSelf="center"
                  fontWeight="bold"
                  textAlign="center"
                >
                  {no}
                </Text>,
                ...grid.members.map((member, index) => {
                  const bromide = grid.cell(member.id, no);
                  const shown = bromide && group.ids.has(bromide.id);
                  return (
                    <Box
                      key={`${group.text}-${member.id}-${no}`}
                      style={{ gridRow: line, gridColumn: String(index + 2) }}
                      p="1.5"
                    >
                      {shown ? (
                        <PhotoTile bromide={bromide} member={member} size="sm" {...actions} />
                      ) : (
                        <Box
                          style={{
                            aspectRatio: bromide
                              ? bromideAspectRatio(bromide)
                              : `${DEFAULT_BROMIDE_ASPECT} / 1`
                          }}
                        />
                      )}
                    </Box>
                  );
                })
              ];
            })
          ];
        })}
      </Box>
    </Box>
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
