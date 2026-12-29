import type { SetlistEntry } from '~/types/performance';

/** The first and the last song of a section. A song without a catalogue entry still holds its place and has no id. */
export function sectionEdges(
  { entries }: { entries: Pick<SetlistEntry, 'kind' | 'section' | 'songId' | 'position'>[] },
  section: SetlistEntry['section']
) {
  const songs = entries
    .filter((entry) => entry.kind === 'song' && entry.section === section)
    .sort((a, b) => a.position - b.position);
  return { first: songs[0]?.songId, last: songs.at(-1)?.songId };
}
