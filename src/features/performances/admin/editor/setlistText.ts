import type { EntryKind, PerformanceSong, SetlistEntry } from '~/types/performance';
import { parseTitleAnnotations } from '../../../../../scripts/performances/version.mjs';
import { catalogCoverStatus, findSongByTitle } from './draft';

export function newEntry(kind: EntryKind, position: number): SetlistEntry {
  return {
    id: window.crypto.randomUUID(),
    position,
    kind,
    songId: null,
    rawTitle: '',
    lengthVariant: kind === 'song' ? 'full' : 'unspecified',
    arrangement: '',
    coverStatus: 'unknown',
    section: 'main',
    medleyGroup: '',
    memberIds: [],
    artistIds: [],
    evidence: []
  };
}

function lineKind(title: string): EntryKind {
  if (/^(?:short|s)?MC$/i.test(title)) return 'mc';
  return /^SE$/i.test(title) ? 'se' : 'song';
}

export function parseSetlistText(text: string, songs: PerformanceSong[], startPosition: number) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !/^https?:/.test(line))
    .map((line) => line.replace(/^(?:[①-⑳]|\d+[.．、)]\s*)\s*/u, ''))
    .filter(Boolean)
    .map((line, index): SetlistEntry => {
      const kind = lineKind(line);
      const entry = newEntry(kind, startPosition + index);
      if (kind !== 'song') return { ...entry, rawTitle: line };
      const exact = findSongByTitle(songs, line);
      const parsed = parseTitleAnnotations(line);
      const song = exact ?? findSongByTitle(songs, parsed.title);
      const annotated = !exact && parsed.lengthVariant !== 'unspecified';
      if (!song && !annotated) return { ...entry, rawTitle: line };
      return {
        ...entry,
        rawTitle: exact ? line : parsed.title,
        songId: song?.id ?? null,
        coverStatus: catalogCoverStatus(song),
        lengthVariant: annotated ? parsed.lengthVariant : 'full',
        arrangement: exact ? '' : parsed.arrangement
      };
    });
}
