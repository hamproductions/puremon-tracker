import { useMemo, type ReactNode } from 'react';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Disclosure } from '~/components/ui/disclosure';
import { FilterChip } from '~/components/ui/filter-chip';
import { Text } from '~/components/ui/text';
import type { Bromide, Catalog, Collection, OwnershipMap } from '~/types';
import { duplicateBromides, memberColor, missingBromides, slotLabel } from '~/utils/stats';
import { ALL_MEMBERS, GROUP_PHOTOS, OSHI_MEMBERS, matchesMember } from './wants';

type Side = 'give' | 'want';

interface CollectionGroup {
  collection: Collection;
  items: { bromide: Bromide; count: number }[];
}

function buildGroups(
  catalog: Catalog,
  ownership: OwnershipMap,
  collections: Collection[],
  side: Side,
  member: string,
  oshi: string[]
): CollectionGroup[] {
  return collections
    .map((c) => ({
      collection: c,
      items:
        side === 'give'
          ? duplicateBromides(catalog, ownership, c.id).map((e) => ({
              bromide: e.bromide,
              count: e.count
            }))
          : missingBromides(catalog, ownership, c.id)
              .filter((b) => matchesMember(b, member, oshi))
              .map((b) => ({ bromide: b, count: 0 }))
    }))
    .filter((g) => g.items.length > 0);
}

interface SideSectionProps {
  catalog: Catalog;
  ownership: OwnershipMap;
  collections: Collection[];
  side: Side;
  member?: string;
  oshi?: string[];
  controls?: ReactNode;
  title: string;
  hint: string;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onSetMany: (ids: string[], on: boolean) => void;
}

const NO_OSHI: string[] = [];

function SideSection({
  catalog,
  ownership,
  collections,
  side,
  member = ALL_MEMBERS,
  oshi = NO_OSHI,
  controls,
  title,
  hint,
  selected,
  onToggle,
  onSetMany
}: SideSectionProps) {
  const groups = useMemo(
    () => buildGroups(catalog, ownership, collections, side, member, oshi),
    [catalog, ownership, collections, side, member, oshi]
  );

  const allIds = useMemo(() => groups.flatMap((g) => g.items.map((i) => i.bromide.id)), [groups]);
  const selectedCount = allIds.filter((id) => selected.has(id)).length;
  const allOn = allIds.length > 0 && selectedCount === allIds.length;
  const visible = new Set(allIds);
  const hidden = [...selected].filter((id) => !visible.has(id));

  return (
    <Stack gap="3">
      <HStack gap="2" justifyContent="space-between" alignItems="center" flexWrap="wrap">
        <HStack gap="2" alignItems="baseline">
          <Text fontSize="sm" fontWeight="bold">
            {title}
          </Text>
          <Badge size="sm" variant="subtle">
            {selected.size}
          </Badge>
        </HStack>
        {allIds.length > 0 ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onSetMany(allIds, !allOn)}>
            {allOn ? '全解除' : '全選択'}
          </Button>
        ) : null}
      </HStack>

      <Text color="fg.muted" fontSize="xs">
        {hint}
      </Text>
      {controls}
      {hidden.length > 0 ? (
        <HStack gap="2" justifyContent="space-between">
          <Text fontSize="sm">ほかに{hidden.length}枚を選択中</Text>
          <Button type="button" size="sm" variant="ghost" onClick={() => onSetMany(hidden, false)}>
            外す
          </Button>
        </HStack>
      ) : null}

      {groups.length === 0 ? (
        <Box
          borderColor="board.border"
          borderRadius="lg"
          borderWidth="1px"
          py="4"
          px="3"
          textAlign="center"
          borderStyle="dashed"
        >
          <Text color="fg.muted" fontSize="xs">
            {side === 'give'
              ? '出せるダブりがありません'
              : member === ALL_MEMBERS
                ? '不足はありません'
                : '選んだメンバーの不足はありません'}
          </Text>
        </Box>
      ) : (
        <Stack gap="0">
          {groups.map(({ collection, items }, index) => {
            const groupIds = items.map((i) => i.bromide.id);
            const groupOn = groupIds.every((id) => selected.has(id));
            return (
              <Disclosure
                key={collection.id}
                title={`${collection.title}（${items.length}）`}
                divider={index > 0}
                open={side === 'give' || index === 0}
              >
                <Stack gap="2">
                  <HStack gap="2" justifyContent="flex-end" alignItems="center">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onSetMany(groupIds, !groupOn)}
                    >
                      {groupOn ? 'まとめて解除' : 'まとめて選択'}
                    </Button>
                  </HStack>
                  <Stack gap="2.5">
                    {groupByMember(catalog, collection, items).map((group) => (
                      <Stack key={group.key} gap="1.5">
                        <HStack gap="1.5" alignItems="center">
                          <Box
                            style={{ backgroundColor: group.color }}
                            flexShrink="0"
                            borderRadius="full"
                            w="2"
                            h="2"
                          />
                          <Text fontSize="xs" fontWeight="bold">
                            {group.name}
                          </Text>
                        </HStack>
                        {[...new Set(group.items.map(({ bromide }) => bromide.size ?? ''))].map(
                          (size) => (
                            <HStack key={size} gap="2" alignItems="start">
                              {size ? (
                                <Text
                                  flexShrink="0"
                                  w="6"
                                  pt="3"
                                  color="fg.muted"
                                  fontSize="xs"
                                  fontWeight="bold"
                                >
                                  {size}
                                </Text>
                              ) : null}
                              <HStack gap="1.5" flexWrap="wrap">
                                {group.items
                                  .filter(({ bromide }) => (bromide.size ?? '') === size)
                                  .map(({ bromide, count }) => {
                                    const on = selected.has(bromide.id);
                                    const slot =
                                      bromide.label ?? bromide.type ?? String(bromide.no);
                                    return (
                                      <styled.button
                                        key={bromide.id}
                                        type="button"
                                        onClick={() => onToggle(bromide.id)}
                                        aria-pressed={on}
                                        aria-label={`${group.name} ${size ? `${size} ` : ''}${slotLabel(bromide)}${side === 'give' ? ` ×${count - 1}` : ''}`}
                                        cursor="pointer"
                                        borderColor={on ? 'accent.emphasized' : 'board.border'}
                                        borderRadius="lg"
                                        borderWidth="1px"
                                        minW="11"
                                        minH="11"
                                        px="2"
                                        color={on ? 'accent.text' : 'fg.muted'}
                                        fontSize="sm"
                                        fontWeight={on ? 'bold' : 'medium'}
                                        fontVariantNumeric="tabular-nums"
                                        bgColor={on ? 'accent.subtle' : 'board.tile'}
                                        _hover={{ borderColor: 'accent.emphasized' }}
                                      >
                                        {slot}
                                        {side === 'give' ? ` ×${count - 1}` : ''}
                                      </styled.button>
                                    );
                                  })}
                              </HStack>
                            </HStack>
                          )
                        )}
                      </Stack>
                    ))}
                  </Stack>
                </Stack>
              </Disclosure>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

function groupByMember(catalog: Catalog, collection: Collection, items: CollectionGroup['items']) {
  const sizes = collection.sizes ?? [];
  const sorted = [...items].sort(
    (a, b) =>
      sizes.indexOf(a.bromide.size ?? '') - sizes.indexOf(b.bromide.size ?? '') ||
      a.bromide.no - b.bromide.no
  );
  const keys = [
    ...catalog.members
      .map((member) => member.id)
      .filter((id) => sorted.some((item) => item.bromide.memberId === id)),
    ...new Set(
      sorted
        .map((item) => item.bromide.memberId ?? '')
        .filter((id) => !catalog.members.some((member) => member.id === id))
    )
  ];
  return keys.map((key) => {
    const member = catalog.members.find((m) => m.id === key);
    return {
      key: key || 'group',
      name: key ? (member?.name ?? key) : '集合写真',
      color: memberColor(catalog, key || null),
      items: sorted.filter((item) => (item.bromide.memberId ?? '') === key)
    };
  });
}

function MemberFilter({
  catalog,
  ownership,
  collections,
  oshi,
  value,
  onChange
}: {
  catalog: Catalog;
  ownership: OwnershipMap;
  collections: Collection[];
  oshi: string[];
  value: string;
  onChange: (member: string) => void;
}) {
  const missing = new Set(
    collections.flatMap((collection) =>
      missingBromides(catalog, ownership, collection.id).map((b) => b.memberId ?? GROUP_PHOTOS)
    )
  );
  const options = [
    { key: ALL_MEMBERS, label: 'すべて' },
    ...(oshi.some((id) => missing.has(id)) || value === OSHI_MEMBERS
      ? [{ key: OSHI_MEMBERS, label: '推し' }]
      : []),
    ...catalog.members
      .filter((member) => missing.has(member.id) || value === member.id)
      .map((member) => ({ key: member.id, label: member.name })),
    ...(missing.has(GROUP_PHOTOS) || value === GROUP_PHOTOS
      ? [{ key: GROUP_PHOTOS, label: '集合' }]
      : [])
  ];
  if (options.length < 3 && value === ALL_MEMBERS) return null;
  return (
    <HStack role="group" aria-label="求めるメンバー" gap="1.5" flexWrap="wrap">
      {options.map(({ key, label }) => (
        <FilterChip key={key} active={value === key} onClick={() => onChange(key)}>
          {label}
        </FilterChip>
      ))}
    </HStack>
  );
}

interface SelectionPanelProps {
  catalog: Catalog;
  ownership: OwnershipMap;
  collections: Collection[];
  gives: Set<string>;
  wants: Set<string>;
  oshi: string[];
  wantMember: string;
  onWantMemberChange: (member: string) => void;
  onToggleGive: (id: string) => void;
  onToggleWant: (id: string) => void;
  onSetGives: (ids: string[], on: boolean) => void;
  onSetWants: (ids: string[], on: boolean) => void;
}

export function SelectionPanel({
  catalog,
  ownership,
  collections,
  gives,
  wants,
  oshi,
  wantMember,
  onWantMemberChange,
  onToggleGive,
  onToggleWant,
  onSetGives,
  onSetWants
}: SelectionPanelProps) {
  return (
    <Grid gap="6" columns={{ base: 1, md: 2 }}>
      <SideSection
        catalog={catalog}
        ownership={ownership}
        collections={collections}
        side="give"
        title="譲（ゆずります）"
        hint="譲らないカードは外してください。×は枚数。"
        selected={gives}
        onToggle={onToggleGive}
        onSetMany={onSetGives}
      />
      <SideSection
        catalog={catalog}
        ownership={ownership}
        collections={collections}
        side="want"
        member={wantMember}
        oshi={oshi}
        controls={
          <MemberFilter
            catalog={catalog}
            ownership={ownership}
            collections={collections}
            oshi={oshi}
            value={wantMember}
            onChange={onWantMemberChange}
          />
        }
        title="求（もとめます）"
        hint="集めたいカードを選んでください。"
        selected={wants}
        onToggle={onToggleWant}
        onSetMany={onSetWants}
      />
    </Grid>
  );
}
