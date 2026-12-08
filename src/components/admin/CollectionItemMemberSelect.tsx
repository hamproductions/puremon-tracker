import { Box, HStack, styled } from 'styled-system/jsx';
import type { Member } from '~/types';

export function CollectionItemMemberSelect({
  member,
  memberId,
  members,
  groupValue,
  onChange
}: {
  member?: Member;
  memberId: string | null | undefined;
  members: Member[];
  groupValue: string;
  onChange: (memberId: string | null) => void;
}) {
  const selectedHistoricalMember =
    member && !members.some((currentMember) => currentMember.id === member.id) ? member : null;

  return (
    <HStack gap="1.5" alignItems="center">
      <Box
        style={{ backgroundColor: member?.color ?? '#cbd5e1' }}
        flexShrink="0"
        borderRadius="full"
        w="2"
        h="2"
      />
      <styled.select
        value={memberId ?? groupValue}
        onChange={(e) => onChange(e.target.value === groupValue ? null : e.target.value)}
        cursor="pointer"
        border="none"
        outline="none"
        w="full"
        color="fg.default"
        fontSize="xs"
        bgColor="transparent"
      >
        <option value={groupValue}>集合</option>
        {members.map((currentMember) => (
          <option key={currentMember.id} value={currentMember.id}>
            {currentMember.name}
          </option>
        ))}
        {selectedHistoricalMember ? (
          <option value={selectedHistoricalMember.id}>{selectedHistoricalMember.name}</option>
        ) : null}
      </styled.select>
    </HStack>
  );
}
