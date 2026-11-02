import type { Member } from '~/types';

export function currentMembers(
  members: Member[],
  on = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
) {
  return members.filter(
    (member) =>
      (!member.joinedOn || member.joinedOn <= on) && (!member.leftOn || member.leftOn >= on)
  );
}
