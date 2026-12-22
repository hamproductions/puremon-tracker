import { Box, HStack, Wrap, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import type { Member } from '~/types';

interface CurrentMemberSelectorProps {
  members: Member[];
  selectedMemberIds: Set<string>;
  onChange: (memberIds: Set<string>) => void;
}

export function CurrentMemberSelector({
  members,
  selectedMemberIds,
  onChange
}: CurrentMemberSelectorProps) {
  const allSelected =
    members.length > 0 && members.every((member) => selectedMemberIds.has(member.id));

  return (
    <HStack gap="2" alignItems="flex-start" flexWrap="wrap">
      <styled.span flex="none" w="20" pt="1" color="fg.muted" fontSize="xs" fontWeight="bold">
        対象メンバー
      </styled.span>
      <Wrap flex="1" gap="2">
        {members.map((member) => {
          const selected = selectedMemberIds.has(member.id);
          return (
            <styled.button
              key={member.id}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                const next = new Set(selectedMemberIds);
                if (selected) next.delete(member.id);
                else next.add(member.id);
                onChange(next);
              }}
              cursor="pointer"
              display="inline-flex"
              gap="1.5"
              alignItems="center"
              borderColor={selected ? 'accent.default' : 'board.border'}
              borderRadius="full"
              borderWidth="1px"
              minH="11"
              py="1"
              px="2.5"
              bgColor={selected ? 'accent.subtle' : 'board.panelSolid'}
              _active={{ bgColor: 'board.tile' }}
              _hover={{ bgColor: 'board.tile' }}
            >
              <Box
                style={{ backgroundColor: member.color }}
                flexShrink="0"
                borderRadius="full"
                w="2"
                h="2"
              />
              <Text fontSize="xs" fontWeight="medium">
                {member.name}
              </Text>
            </styled.button>
          );
        })}
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            onChange(allSelected ? new Set() : new Set(members.map((member) => member.id)))
          }
          minH="11"
        >
          {allSelected ? '全解除' : '全選択'}
        </Button>
      </Wrap>
    </HStack>
  );
}
