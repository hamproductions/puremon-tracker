import { FaPlus } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Text } from '~/components/ui/text';
import { BromideTile } from '~/components/bromide/BromideTile';
import type { Bromide, Catalog, Member } from '~/types';
import { DEFAULT_BROMIDE_ASPECT, bromideAspectRatio } from '~/utils/aspect';
import { bromideCount, memberMap, slotLabel } from '~/utils/stats';

interface GridViewProps {
  ownership: Record<string, number>;
  toggle: (id: string) => void;
  setCount: (id: string, n: number) => void;
  shouldShow: (bromide?: Bromide) => boolean;
  adminEdit?: boolean;
  imageEdit?: boolean;
  canPickImage?: boolean;
  pickImage?: (b: Bromide, file: File) => void | Promise<void>;
  removeImage?: (b: Bromide) => void;
  gridCellMin: number;
  compact: boolean;
}

interface MemberGridProps extends GridViewProps {
  grid: {
    members: Member[];
    numbers: number[];
    cell: (m: string, n: number) => Bromide | undefined;
  };
}

interface OwnershipGroup {
  owned: boolean;
  label: '未所持' | '所持';
  cards: Bromide[];
}

function groupByOwnership(cards: Bromide[], ownership: Record<string, number>): OwnershipGroup[] {
  const groups: OwnershipGroup[] = [
    {
      owned: false,
      label: '未所持',
      cards: cards.filter((bromide) => bromideCount(ownership, bromide) === 0)
    },
    {
      owned: true,
      label: '所持',
      cards: cards.filter((bromide) => bromideCount(ownership, bromide) > 0)
    }
  ];
  return groups.filter((group) => group.cards.length > 0);
}

function OwnershipHeading({ group }: { group: OwnershipGroup }) {
  return (
    <Text style={{ gridColumn: '1 / -1' }} fontSize="sm" fontWeight="bold">
      {group.label}（{group.cards.length}枚）
    </Text>
  );
}

function groupedTiles(
  cards: Bromide[],
  ownership: Record<string, number>,
  renderTile: (bromide: Bromide) => React.ReactNode
) {
  const groups = groupByOwnership(cards, ownership);
  return groups.flatMap((group) => [
    ...(groups.length > 1
      ? [<OwnershipHeading key={`ownership-${group.label}`} group={group} />]
      : []),
    ...group.cards.map(renderTile)
  ]);
}

function SectionPanel({
  title,
  color,
  cards,
  ownership,
  children
}: {
  title: string;
  color?: string;
  cards: Bromide[];
  ownership: Record<string, number>;
  children: React.ReactNode;
}) {
  const owned = cards.filter((bromide) => bromideCount(ownership, bromide) > 0).length;
  return (
    <Stack
      gap="3"
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      p="3.5"
      bgColor="board.panelSolid"
    >
      <HStack gap="2" alignItems="center">
        {color ? <Box style={{ backgroundColor: color }} borderRadius="full" w="3" h="3" /> : null}
        <Text fontWeight="bold">{title}</Text>
        <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {owned}/{cards.length}
        </Text>
      </HStack>
      {children}
    </Stack>
  );
}

export function MemberGridTable({
  grid,
  ownership,
  toggle,
  setCount,
  shouldShow,
  adminEdit,
  imageEdit,
  canPickImage,
  pickImage,
  removeImage,
  gridCellMin,
  compact
}: MemberGridProps) {
  const visibleCards = grid.numbers
    .flatMap((no) => grid.members.map((member) => grid.cell(member.id, no)))
    .filter((bromide): bromide is Bromide => Boolean(bromide) && shouldShow(bromide));
  const groups = groupByOwnership(visibleCards, ownership);
  const items: React.ReactNode[] = [];

  items.push(
    <Box
      key="corner"
      style={{ gridRow: '1', gridColumn: '1' }}
      zIndex="2"
      position="sticky"
      left="0"
      borderColor="board.border"
      borderRightWidth="1px"
      borderBottomWidth="1px"
      bgColor="board.panelSolid"
    />
  );
  grid.members.forEach((member, index) => {
    items.push(
      <HStack
        key={member.id}
        style={{ gridRow: '1', gridColumn: String(index + 2) }}
        zIndex="1"
        position="sticky"
        top="0"
        gap="1.5"
        justifyContent="center"
        alignItems="center"
        borderColor="board.border"
        borderBottomWidth="1px"
        py="2.5"
        px="1.5"
        bgColor="board.panelSolid"
      >
        <Box
          style={{ backgroundColor: member.color }}
          flexShrink="0"
          borderRadius="full"
          w="2.5"
          h="2.5"
        />
        <Text fontSize="xs" fontWeight="bold" truncate>
          {member.name}
        </Text>
      </HStack>
    );
  });

  let row = 2;
  for (const group of groups) {
    const numbers = grid.numbers.filter((no) =>
      grid.members.some((member) => {
        const bromide = grid.cell(member.id, no);
        return (
          bromide && shouldShow(bromide) && bromideCount(ownership, bromide) > 0 === group.owned
        );
      })
    );
    items.push(
      <Box
        key={`ownership-${group.label}`}
        style={{ gridRow: String(row), gridColumn: '1 / -1' }}
        borderColor="board.border"
        borderTopWidth="1px"
        py="1.5"
        px="2"
        bgColor="board.panel"
      >
        <OwnershipHeading group={group} />
      </Box>
    );
    row += 1;

    for (const no of numbers) {
      items.push(
        <Center
          key={`number-${group.label}-${no}`}
          style={{ gridRow: String(row), gridColumn: '1' }}
          zIndex="1"
          position="sticky"
          left="0"
          borderColor="board.border"
          borderTopWidth="1px"
          borderRightWidth="1px"
          color="fg.muted"
          fontSize="xs"
          fontWeight="bold"
          bgColor="board.panelSolid"
        >
          {String(no)}
        </Center>
      );
      grid.members.forEach((member, index) => {
        const bromide = grid.cell(member.id, no);
        const show = Boolean(
          bromide && shouldShow(bromide) && bromideCount(ownership, bromide) > 0 === group.owned
        );
        items.push(
          <Box
            key={show && bromide ? bromide.id : `placeholder-${group.label}-${member.id}-${no}`}
            style={{ gridRow: String(row), gridColumn: String(index + 2) }}
            borderColor="board.border"
            borderTopWidth="1px"
            borderLeftWidth="1px"
            p="1.5"
          >
            {bromide && show ? (
              <BromideTile
                bromide={bromide}
                member={member}
                count={bromideCount(ownership, bromide)}
                onToggle={() => toggle(bromide.id)}
                onSetCount={(n) => setCount(bromide.id, n)}
                size="sm"
                compact={compact}
                adminEdit={adminEdit}
                imageEdit={imageEdit}
                onPickImage={
                  canPickImage && pickImage ? (file) => pickImage(bromide, file) : undefined
                }
                onRemoveImage={removeImage ? () => removeImage(bromide) : undefined}
              />
            ) : (
              <Box
                style={
                  compact
                    ? undefined
                    : {
                        aspectRatio: bromide
                          ? bromideAspectRatio(bromide)
                          : `${DEFAULT_BROMIDE_ASPECT} / 1`
                      }
                }
                borderRadius="lg"
                minH={compact ? '12' : undefined}
                bgColor="bg.muted"
                opacity={0.3}
              />
            )}
          </Box>
        );
      });
      row += 1;
    }
  }

  return (
    <Box
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      bgColor="board.panelSolid"
      overflowX="auto"
    >
      <Box
        style={{
          gridTemplateColumns: `56px repeat(${grid.members.length}, minmax(${(compact ? Math.max(gridCellMin, 196) : gridCellMin) + 24}px, 1fr))`
        }}
        display="grid"
        minW="fit-content"
      >
        {items}
      </Box>
    </Box>
  );
}

function Center(props: React.ComponentProps<typeof styled.div>) {
  return <styled.div display="flex" justifyContent="center" alignItems="center" {...props} />;
}

export function EmptyState({ missingOnly }: { missingOnly: boolean }) {
  return (
    <Center
      gap="1"
      flexDirection="column"
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      py="12"
      px="4"
      bgColor="board.panel"
    >
      <Text fontWeight="bold">
        {missingOnly ? 'コンプ達成！🎉' : '表示するブロマイドがありません'}
      </Text>
      {missingOnly ? (
        <Text color="fg.muted" fontSize="sm">
          すべて揃っています。
        </Text>
      ) : null}
    </Center>
  );
}

export function MemberSections({
  grid,
  ownership,
  toggle,
  setCount,
  shouldShow,
  adminEdit,
  imageEdit,
  canPickImage,
  pickImage,
  removeImage,
  gridCellMin,
  compact
}: MemberGridProps) {
  return (
    <Stack gap="4">
      {grid.members.map((m) => {
        const cells = grid.numbers
          .map((no) => grid.cell(m.id, no))
          .filter((b): b is Bromide => Boolean(b) && shouldShow(b));
        if (cells.length === 0) return null;
        return (
          <SectionPanel
            key={m.id}
            title={m.name}
            cards={cells}
            ownership={ownership}
            color={m.color}
          >
            <Grid
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? Math.max(gridCellMin, 196) : gridCellMin}px, 1fr))`
              }}
              gap="3"
            >
              {groupedTiles(cells, ownership, (bromide) => (
                <Stack key={bromide.id} gap="1.5">
                  <BromideTile
                    bromide={bromide}
                    member={m}
                    count={bromideCount(ownership, bromide)}
                    onToggle={() => toggle(bromide.id)}
                    onSetCount={(n) => setCount(bromide.id, n)}
                    label={slotLabel(bromide)}
                    size="md"
                    showStepper
                    compact={compact}
                    adminEdit={adminEdit}
                    imageEdit={imageEdit}
                    onPickImage={
                      canPickImage && pickImage ? (file) => pickImage(bromide, file) : undefined
                    }
                    onRemoveImage={removeImage ? () => removeImage(bromide) : undefined}
                  />
                </Stack>
              ))}
            </Grid>
          </SectionPanel>
        );
      })}
    </Stack>
  );
}

interface FlatGridProps extends GridViewProps {
  catalog: Catalog;
  bromides: Bromide[];
  onEditItem?: (b: Bromide) => void;
  onRemoveItem?: (b: Bromide) => void;
  onAddCard?: () => void;
}

export function FlatGridView({
  catalog,
  bromides,
  ownership,
  toggle,
  setCount,
  shouldShow,
  adminEdit,
  imageEdit,
  canPickImage,
  pickImage,
  removeImage,
  gridCellMin,
  compact,
  onEditItem,
  onRemoveItem,
  onAddCard
}: FlatGridProps) {
  const visible = adminEdit ? bromides : bromides.filter((b) => shouldShow(b));
  const mm = memberMap(catalog);
  if (visible.length === 0 && !onAddCard) {
    return <EmptyState missingOnly={bromides.length > 0} />;
  }
  const columnMin = compact ? Math.max(gridCellMin, 196) : gridCellMin;
  const fullLabel = (bromide: Bromide) => {
    if (!bromide.memberId) return `集合 ${slotLabel(bromide)}`;
    const member = mm.get(bromide.memberId);
    return `${member ? `${member.name} ` : ''}${slotLabel(bromide)}`;
  };
  const renderCards = (
    cards: Bromide[],
    cardLabel: (bromide: Bromide) => string,
    includeAddCard = false
  ) => (
    <Grid
      style={{
        gridTemplateColumns: `repeat(auto-fill, minmax(${columnMin}px, 1fr))`
      }}
      gap="3"
    >
      {groupedTiles(cards, ownership, (bromide) => (
        <Stack key={bromide.id} gap="1.5">
          <BromideTile
            bromide={bromide}
            member={bromide.memberId ? (mm.get(bromide.memberId) ?? null) : null}
            count={bromideCount(ownership, bromide)}
            onToggle={() => toggle(bromide.id)}
            onSetCount={(n) => setCount(bromide.id, n)}
            label={cardLabel(bromide)}
            size="md"
            showStepper
            compact={compact}
            adminEdit={adminEdit}
            imageEdit={imageEdit}
            onPickImage={canPickImage && pickImage ? (file) => pickImage(bromide, file) : undefined}
            onRemoveImage={removeImage ? () => removeImage(bromide) : undefined}
            onEditMember={onEditItem ? () => onEditItem(bromide) : undefined}
            onRemoveCard={onRemoveItem ? () => onRemoveItem(bromide) : undefined}
          />
        </Stack>
      ))}
      {includeAddCard && onAddCard ? (
        <styled.button
          type="button"
          onClick={onAddCard}
          aria-label="カードを追加"
          cursor="pointer"
          display="flex"
          gap="1"
          flexDirection="column"
          justifyContent="center"
          alignItems="center"
          aspectRatio={compact ? undefined : String(DEFAULT_BROMIDE_ASPECT)}
          borderColor="board.border"
          borderRadius="lg"
          borderWidth="2px"
          minH={compact ? '12' : undefined}
          color="fg.muted"
          bgColor="board.missing"
          borderStyle="dashed"
          _hover={{ borderColor: 'accent.default', color: 'accent.text' }}
        >
          <FaPlus size={18} />
          <styled.span fontSize="2xs" fontWeight="bold">
            カード追加
          </styled.span>
        </styled.button>
      ) : null}
    </Grid>
  );

  const memberCards = visible.filter((b) => b.memberId !== null);
  if (memberCards.length === 0) return renderCards(visible, fullLabel, true);

  const memberSections = catalog.members
    .map((member) => ({ member, cards: memberCards.filter((b) => b.memberId === member.id) }))
    .filter((section) => section.cards.length > 0);
  const unmatchedCards = memberCards.filter((b) => b.memberId !== null && !mm.has(b.memberId));
  const groupCards = visible.filter((b) => b.memberId === null);
  return (
    <Stack gap="4">
      {memberSections.map(({ member, cards }) => (
        <SectionPanel
          key={member.id}
          title={member.name}
          cards={cards}
          ownership={ownership}
          color={member.color}
        >
          {renderCards(cards, slotLabel)}
        </SectionPanel>
      ))}
      {unmatchedCards.length > 0 ? renderCards(unmatchedCards, fullLabel) : null}
      {groupCards.length > 0 ? (
        <SectionPanel title="集合写真" cards={groupCards} ownership={ownership}>
          {renderCards(groupCards, slotLabel)}
        </SectionPanel>
      ) : null}
      {onAddCard ? renderCards([], fullLabel, true) : null}
    </Stack>
  );
}
