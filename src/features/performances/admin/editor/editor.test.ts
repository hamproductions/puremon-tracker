import { describe, expect, test } from 'bun:test';
import type { PerformanceSong } from '~/types/performance';
import { type EditorDraft, draftPayload } from './draft';
import { composeEventTime } from './eventTime';
import { joinNotes, splitNotes } from './reviewNotes';
import { parseSetlistText } from './setlistText';

const songs = [
  { id: 'a', title: 'Trip Stream!!', aliases: [], reading: '', repertoire: 'original' }
] as PerformanceSong[];
globalThis.window ??= globalThis as Window & typeof globalThis;

describe('performance editor input', () => {
  test('reads lengths for known and unknown songs and ignores tags, numbers and links', () => {
    const entries = parseSetlistText(
      '#ピュアモンセトリ\n①\nTrip Stream!!(1half)\nMC\n2. 新曲(1half)\nhttps://x.com/a',
      songs,
      3
    );
    expect(
      entries.map(({ position, kind, rawTitle, songId, lengthVariant, coverStatus }) => [
        position,
        kind,
        rawTitle,
        songId,
        lengthVariant,
        coverStatus
      ])
    ).toEqual([
      [3, 'song', 'Trip Stream!!', 'a', 'half', 'original'],
      [4, 'mc', 'MC', null, 'unspecified', 'unknown'],
      [5, 'song', '新曲', null, 'half', 'unknown']
    ]);
  });
  test('only small-hours times after the reference roll to the next day', () => {
    const start = '2026-12-20T23:00:00+09:00';
    expect(composeEventTime('2026-12-20', '01:30', start)).toBe('2026-12-21T01:30:00+09:00');
    expect(composeEventTime('2026-12-20', '23:00', start)).toBe(start);
    expect(composeEventTime('2026-12-20', '22:00', start)).toBe('2026-12-20T22:00:00+09:00');
  });
  test('keeps automation notes out of the public note', () => {
    const notes = joinNotes(['確認事項: A / B'], '公開メモ');
    expect(splitNotes(notes)).toEqual({
      automatic: ['確認事項: A / B'],
      checks: ['A', 'B'],
      publicNotes: '公開メモ'
    });
  });
  test('sends the release source of every song on the setlist', () => {
    const song = (id: string) => ({
      ...songs[0],
      id,
      releaseEvidence: [{ sourceId: `release-${id}`, fieldPath: 'releasedOn', quote: 'q' }]
    });
    const draft = {
      event: { evidence: [] },
      performance: {
        status: 'draft',
        sourceIds: ['tweet'],
        participation: [],
        entries: [{ songId: 'a', artistIds: [], evidence: [] }]
      },
      songs: [song('a'), song('b')],
      artists: [],
      sources: ['tweet', 'release-a', 'release-b'].map((id) => ({ id })),
      costumes: []
    } as unknown as EditorDraft;
    expect(draftPayload(draft, 1).sources.map(({ id }) => id)).toEqual(['tweet', 'release-a']);
  });
});
