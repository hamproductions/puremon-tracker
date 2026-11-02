import type { PerformanceSong, SetlistEntryTag } from '~/types/performance';

export const ENTRY_TAG_LABELS: Record<SetlistEntryTag, string> = {
  debut: '初披露'
};

export const DEBUT_SONG_TITLES = new Set(['しゅがぴゅあ', 'カナリアンフライト', '君がいた渚']);

export function canTagDebut(song: Pick<PerformanceSong, 'title'> | undefined) {
  return Boolean(song && DEBUT_SONG_TITLES.has(song.title));
}
