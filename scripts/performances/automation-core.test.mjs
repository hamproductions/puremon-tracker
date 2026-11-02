import { describe, expect, test } from 'bun:test';
import {
  matchAutomaticEvent,
  nextSetlistCheck,
  parseAutomaticSetlist,
  verifiedPost
} from './automation-core.mjs';

const songs = [
  'PURE×PURE×PURE',
  'Trip Stream!!',
  '超純正ピュアリーチューン',
  '瞬感リスグラシュ',
  'カナリアンフライト',
  'Over the Future',
  'まだ誰も知らない明日へ',
  'Secret Story',
  'しゅがぴゅあ',
  '教えてダーウィン'
].map((title, index) => ({ id: String(index), title, aliases: [], repertoire: 'original' }));
const post = {
  id: '2116904046221292005',
  authorId: '731488799830642688',
  memberId: 'reina',
  handle: 'ReiNa_AnDoh25',
  postedAt: '2026-11-01T14:43:49.000Z',
  mediaUrls: [],
  text: '#ピュアモンセトリ\n①\nPURE×PURE×PURE\nTrip Stream!!(1half)\n超純正ピュアリーチューン\n瞬感リスグラシュ\nカナリアンフライト(VIP撮可)\n②\nOver the Future\nまだ誰も知らない明日へ(1half)\nSecret Story(1half)\nしゅがぴゅあ\n教えてダーウィン'
};
const event = {
  id: '491772',
  date: '2026-11-01',
  title: 'ライブレボルト道場 ～vsピュアリーモンスター～',
  venue: '中野坂上S.U.B TOKYO'
};
const parent = {
  authorId: post.authorId,
  text: 'ライブレボルト道場 vsピュアリーモンスター\n@ S.U.B TOKYO'
};

describe('automatic member setlists', () => {
  test('same live remains one ordered setlist with exact lengths', () => {
    const value = parseAutomaticSetlist(post, { songs });
    expect(value.slots).toHaveLength(1);
    expect(value.slots[0].entries).toHaveLength(10);
    expect(value.slots[0].entries.filter((e) => e.lengthVariant === 'half')).toHaveLength(3);
    expect(value.slots[0].entries[4].arrangement).toBe('VIP撮可');
    expect(value.slots[0].entries[9].rawTitle).toBe('教えてダーウィン');
    expect(value.unresolved).toEqual([]);
  });
  test('unknown songs and images require review', () => {
    expect(
      parseAutomaticSetlist({ ...post, text: 'Unknown cover' }, { songs }).unresolved
    ).not.toHaveLength(0);
    expect(
      parseAutomaticSetlist(
        { ...post, mediaUrls: ['https://pbs.twimg.com/media/example.jpg'] },
        { songs }
      ).unresolved
    ).not.toHaveLength(0);
  });
  test('requires exact unique event and same verified parent author', () => {
    expect(matchAutomaticEvent(post, parent, [event])?.id).toBe('491772');
    expect(matchAutomaticEvent(post, parent, [event, { ...event, id: 'duplicate' }])).toBeNull();
    expect(matchAutomaticEvent(post, { ...parent, authorId: 'other' }, [event])).toBeNull();
    expect(matchAutomaticEvent(post, null, [event])).toBeNull();
  });
  test('after-midnight recap can match previous JST day', () => {
    expect(
      matchAutomaticEvent({ ...post, postedAt: '2026-11-01T16:00:00Z' }, parent, [event])?.id
    ).toBe('491772');
    expect(
      matchAutomaticEvent({ ...post, postedAt: '2026-11-01T22:00:00Z' }, parent, [event])
    ).toBeNull();
  });
  test('only immutable allowed member IDs accepted', () => {
    const accounts = {
      accounts: [{ enabled: true, userId: post.authorId, memberId: 'reina', handle: post.handle }]
    };
    const tweet = {
      id: post.id,
      text: post.text,
      createdAt: post.postedAt,
      author: { id: post.authorId }
    };
    expect(verifiedPost(tweet, accounts)?.memberId).toBe('reina');
    expect(verifiedPost({ ...tweet, author: { id: 'fan' } }, accounts)).toBeNull();
    expect(verifiedPost({ ...tweet, isRetweet: true }, accounts)).toBeNull();
  });
});

describe('next-day 07:00 JST', () => {
  test('normal event waits until next morning', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '18:30', endTime: '22:00' })).toBe(
      '2026-11-01T22:00:00.000Z'
    );
  });
  test('overnight event waits until after its ending', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00', endTime: '02:00' })).toBe(
      '2026-11-01T22:00:00.000Z'
    );
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00', endTime: '07:00' })).toBe(
      '2026-11-01T22:00:00.000Z'
    );
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00', endTime: '08:00' })).toBe(
      '2026-11-02T22:00:00.000Z'
    );
  });
  test('ambiguous overnight event is not silently scheduled', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00' })).toBeNull();
  });
});
