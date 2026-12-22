import type { PerformanceArtist } from '~/types/performance';

export interface NewSongFields {
  title: string;
  reading: string;
  originalArtist: string;
}

export interface NewArtistFields {
  name: string;
  kind: PerformanceArtist['kind'] | '';
  memberIds: string[];
}

export interface EntryCreatorFields {
  song: NewSongFields;
  artist: NewArtistFields;
}

export type EntryCreatorUpdate =
  | { kind: 'song'; value: NewSongFields }
  | { kind: 'artist'; value: NewArtistFields };

export const EMPTY_ENTRY_CREATOR_FIELDS: EntryCreatorFields = {
  song: { title: '', reading: '', originalArtist: '' },
  artist: { name: '', kind: '', memberIds: [] }
};

export function hasPendingCreatorFields(fields: EntryCreatorFields) {
  return (
    Boolean(fields.song.title || fields.song.reading || fields.song.originalArtist) ||
    Boolean(fields.artist.name || fields.artist.kind || fields.artist.memberIds.length)
  );
}
