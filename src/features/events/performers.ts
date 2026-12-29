import roster from '../../../data/performances/event-members.json';

const GROUP = 'ピュアリーモンスター';
const members = new Set(roster.members.map(({ name }) => name));

/** The members of the group, and everybody else. Without named members the group stands for them. */
export function splitPerformers(performers: string[]) {
  const named = performers.filter((name) => members.has(name));
  return {
    members: named.length > 0 || !performers.includes(GROUP) ? named : [GROUP],
    guests: performers.filter((name) => name !== GROUP && !members.has(name))
  };
}
