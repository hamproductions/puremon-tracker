import { expect, test } from 'bun:test';
import { sectionEdges } from './sectionEdges';

const song = (position: number, songId: string | null) =>
  ({ kind: 'song', section: 'main', position, songId }) as const;

test('a song without a catalogue entry still counts as the first or last one', () => {
  const entries = [song(2, 'a'), song(1, null), song(3, 'b')];
  expect(sectionEdges({ entries }, 'main')).toEqual({ first: null, last: 'b' });
  expect(sectionEdges({ entries }, 'encore')).toEqual({ first: undefined, last: undefined });
});
