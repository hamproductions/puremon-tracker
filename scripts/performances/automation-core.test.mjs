import { describe, expect, test } from 'bun:test';
import {
  automaticDraftCandidate,
  automaticEventDraft,
  matchAutomaticEvent,
  matchDraftEvent,
  matchDoubts,
  movedDraft,
  nextSetlistCheck,
  parseAutomaticSetlist,
  retryAfterMiss,
  verifiedPost
} from './automation-core.mjs';
import { enrichEventParticipation } from './event-participation.mjs';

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
  postedAt: '2026-11-01T14:40:00.000Z',
  text: 'ライブレボルト道場 vsピュアリーモンスター\n@ S.U.B TOKYO'
};

describe('automatic member setlists', () => {
  test('sports recap matches multiline title and keeps competitions out of songs', () => {
    const recap = {
      ...post,
      postedAt: '2026-11-23T12:32:31Z',
      text: '#ピュアモンセトリ\n応援合戦📣\nしゅがぴゅあ\n競技\n①握力対決\n💚、🤍\n②この中身はなんだろう\n♥️、🤍\n③万歩計リレー\n💚、🍑、🧡'
    };
    const sports = {
      id: '500510',
      date: '2026-11-23',
      title: 'エラバレシ定期公演〜エラバレシ vs ピュアリーモンスター',
      venue: 'W:IKE329'
    };
    const context = {
      ...parent,
      postedAt: recap.postedAt,
      text: 'エラバレシさん定期公演\nエラバレシ vs ピュアリーモンスター 秋の大運動会\n@池袋W:IKE329'
    };
    expect(matchDraftEvent(recap, context, [sports])?.id).toBe('500510');
    expect(matchDraftEvent(recap, context, [sports, { ...sports, id: 'other' }])).toBeNull();
    const extraction = parseAutomaticSetlist(recap, { songs });
    expect(extraction.slots[0].entries.map((entry) => entry.rawTitle)).toEqual(['しゅがぴゅあ']);
    expect(extraction.unresolved).toContain('競技プログラムを確認: ①握力対決');
  });
  test('draft carries named recap absence with its source without inventing singers', () => {
    const value = automaticDraftCandidate(
      { entries: [], participation: [], sourceIds: [] },
      post,
      {
        ...parent,
        id: '2124478687664091449',
        text: 'りなちゃんおやすみの6人でのパフォーマンスでした'
      },
      parseAutomaticSetlist(post, { songs }),
      { members: [{ id: 'rina', name: '勝野里奈', nickname: 'りなりー' }] }
    );
    expect(value.participation).toHaveLength(1);
    expect(value.participation[0]).toMatchObject({
      memberId: 'rina',
      actualStatus: 'absent',
      announcedStatus: 'unknown',
      scope: 'event'
    });
    expect(value.participation[0].evidence[0].quote).toContain('りなちゃんおやすみ');
    expect(value.entries.every((entry) => entry.memberIds.length === 0)).toBe(true);
  });
  test('unnamed reduced lineup is flagged without borrowing tomorrow absence', () => {
    const value = automaticDraftCandidate(
      { entries: [], participation: [], sourceIds: [] },
      post,
      {
        ...parent,
        id: '2124144464671408537',
        text: '5人での出演となりまして\n明日はりなちゃんおやすみで6人です'
      },
      parseAutomaticSetlist(post, { songs }),
      { members: [{ id: 'rina', name: '勝野里奈', nickname: 'りなりー' }] }
    );
    expect(value.participation).toEqual([]);
    expect(value.notes).toContain('5人での出演となりまして');
    expect(value.notes).toContain('参加状況');
  });
  test('draft preserves reviewed participation and rejects negated or foreign absence claims', () => {
    const reviewed = { memberId: 'rina', actualStatus: 'partial', scope: 'event', evidence: [] };
    const queued = { entries: [], participation: [reviewed], sourceIds: [] };
    const catalog = { members: [{ id: 'rina', name: '勝野里奈' }] };
    const extraction = parseAutomaticSetlist(post, { songs });
    expect(
      automaticDraftCandidate(
        queued,
        post,
        {
          ...parent,
          id: 'parent',
          text: '勝野里奈は欠席'
        },
        extraction,
        catalog
      ).participation
    ).toEqual([reviewed]);
    for (const text of [
      '勝野里奈は欠席ではない',
      '明日は勝野里奈がお休み',
      '勝野里奈は欠席の予定',
      '明日のライブは\nりなちゃんおやすみで6人です',
      '昨日はりなちゃんおやすみでした',
      'りなちゃんおやすみ明けのステージでした',
      'りなちゃんは欠席かと思ったけど出演しました'
    ]) {
      expect(
        automaticDraftCandidate(
          { ...queued, participation: [] },
          post,
          {
            ...parent,
            id: 'parent',
            text
          },
          extraction,
          catalog
        ).participation
      ).toEqual([]);
    }
    expect(
      automaticDraftCandidate(
        { ...queued, participation: [] },
        post,
        {
          authorId: 'other',
          id: 'parent',
          text: '勝野里奈は欠席'
        },
        extraction,
        catalog
      ).participation
    ).toEqual([]);
    expect(
      automaticDraftCandidate(
        { ...queued, participation: [] },
        post,
        {
          ...parent,
          id: 'parent',
          text: '本日はりなちゃんおやすみで、明日は運動会です'
        },
        extraction,
        catalog
      ).participation[0]?.memberId
    ).toBe('rina');
    const photos = automaticDraftCandidate(
      { ...queued, participation: [] },
      post,
      {
        ...parent,
        id: 'parent',
        text: '出演後に5人で写真を撮りました'
      },
      extraction,
      catalog
    );
    expect(photos.notes).not.toContain('参加状況');
  });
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
      matchAutomaticEvent({ ...post, postedAt: '2026-11-02T14:59:00Z' }, parent, [event])?.id
    ).toBe('491772');
    expect(
      matchAutomaticEvent({ ...post, postedAt: '2026-11-02T15:00:00Z' }, parent, [event])
    ).toBeNull();
  });
  describe('lives with the same title on 31 December and 1 January', () => {
    const title = '年越し大感謝祭ライブ';
    const live = (id, date, more = {}) => ({
      id,
      date,
      title,
      venue: 'Zepp Haneda (TOKYO)',
      startTime: '18:00',
      ...more
    });
    const recap = { authorId: post.authorId, text: `${title}\n@ Zepp Haneda\nありがとう！` };
    const pick = (lives, postedAt, { thanksAt = postedAt, online = [] } = {}) =>
      matchDraftEvent({ ...post, postedAt }, { ...recap, postedAt: thanksAt }, lives, (item) =>
        online.includes(item.id)
      )?.id ?? null;
    const matched = (postedAt, first = {}, second = {}, options = {}) =>
      pick([live('dec31', '2026-12-31', first), live('jan1', '2027-01-01', second)], postedAt, options);
    test('a setlist goes only to a live that has begun', () => {
      expect(matched('2026-12-31T17:59:00+09:00')).toBeNull();
      expect(matched('2026-12-31T21:00:00+09:00')).toBe('dec31');
      expect(matched('2027-01-01T03:00:00+09:00')).toBe('dec31');
      expect(matched('2027-01-01T10:01:00+09:00')).toBe('dec31');
      expect(matched('2027-01-01T17:59:00+09:00')).toBe('dec31');
    });
    test('nothing is matched when both could be meant', () => {
      expect(matched('2027-01-01T21:00:00+09:00')).toBeNull();
      expect(matched('2027-01-01T10:01:00+09:00', {}, { startTime: null })).toBeNull();
    });
    test('the second evening is clear once the first has its setlist', () => {
      const online = ['dec31'];
      const night = '2027-01-01T21:00:00+09:00';
      expect(matched(night, {}, {}, { online })).toBe('jan1');
      expect(matched(night, {}, {}, { online: ['dec31', 'jan1'] })).toBeNull();
      expect(matched('2027-01-01T10:01:00+09:00', {}, {}, { online })).toBe('dec31');
    });
    test('a corrected setlist stays with the live its thanks post was about', () => {
      const thanksAt = '2026-12-31T22:00:00+09:00';
      const corrected = '2027-01-01T18:20:00+09:00';
      expect(matched(corrected, {}, {}, { thanksAt, online: ['dec31'] })).toBe('dec31');
      expect(matched(corrected, {}, {}, { online: ['dec31'] })).toBeNull();
    });
    test('an evening show does not get the setlist of the matinee', () => {
      const day = [
        live('matinee', '2026-12-31', { startTime: '13:00', endTime: '15:00' }),
        live('evening', '2026-12-31', { startTime: '18:00', endTime: '20:00' })
      ];
      const online = ['matinee'];
      const thanksAt = '2026-12-31T15:40:00+09:00';
      expect(pick(day, '2026-12-31T18:30:00+09:00', { thanksAt, online })).toBe('matinee');
      expect(pick(day, '2026-12-31T18:30:00+09:00', { online })).toBeNull();
      expect(pick(day, '2026-12-31T20:30:00+09:00', { online })).toBe('evening');
    });
    test('a second setlist of the later evening does not go to the earlier one', () => {
      expect(matched('2027-01-01T22:00:00+09:00', {}, {}, { online: ['jan1'] })).toBeNull();
    });
    test('a late setlist waits while an earlier live has none', () => {
      const late = '2027-01-02T11:00:00+09:00';
      expect(matched(late)).toBeNull();
      expect(matched(late, {}, {}, { online: ['dec31'] })).toBe('jan1');
    });
    test('Day1 and Day2 under the short title follow the same rule', () => {
      const days = [{ title: `${title} Day1` }, { title: `${title} Day2` }];
      expect(matched('2027-01-01T10:01:00+09:00', ...days)).toBe('dec31');
      expect(matched('2027-01-01T21:00:00+09:00', ...days)).toBeNull();
    });
    test('a countdown that starts at 24:30 begins after midnight', () => {
      const countdown = { startTime: '24:30' };
      expect(matched('2027-01-01T00:10:00+09:00', countdown)).toBeNull();
      expect(matched('2027-01-01T01:30:00+09:00', countdown)).toBe('dec31');
    });
  });
  test('draft matching accepts unique abbreviated event headings from the same author', () => {
    const recap = { ...post, postedAt: '2026-11-08T14:37:10.000Z' };
    const events = [
      {
        id: '496772',
        date: '2026-11-08',
        title: 'Yupiteru presents お台場痛車天国2026 AUTUMN 痛天SPECIAL LIVE',
        venue: 'お台場・青海特設会場'
      },
      {
        id: '498151',
        date: '2026-11-08',
        title: '【振替】ピュアリーモンスター 百瀬安由未 Birthday Live2026',
        venue: 'GOTANDA G7'
      }
    ];
    const outdoor = {
      authorId: post.authorId,
      postedAt: recap.postedAt,
      text: '#お台場痛車天国2026AUTUMN\n@お台場野外特設会場\nありがとうございました'
    };
    const birthday = {
      authorId: post.authorId,
      postedAt: recap.postedAt,
      text: '百瀬安由未 Birthday Live2026\n@ GOTANDA G7\nありがとうございました'
    };
    expect(matchDraftEvent(recap, outdoor, events)?.id).toBe('496772');
    expect(matchDraftEvent(recap, birthday, events)?.id).toBe('498151');
    expect(matchAutomaticEvent(recap, outdoor, events)).toBeNull();
    expect(matchDraftEvent(recap, { ...outdoor, authorId: 'other' }, events)).toBeNull();
    expect(
      matchDraftEvent(recap, outdoor, [...events, { ...events[0], id: 'another-session' }])
    ).toBeNull();
    expect(
      matchDraftEvent(recap, { ...outdoor, text: 'ありがとうございました' }, events)
    ).toBeNull();
  });
  describe('a recap that shortens the title of a two-day series', () => {
    const recap = {
      ...post,
      postedAt: '2026-12-29T07:08:57.000Z',
      text: '#ピュアモンセトリ\n\n瞬感リスグラシュ\nMC\nSecret Story'
    };
    const thanks = {
      id: '2137808061238755423',
      authorId: post.authorId,
      postedAt: '2026-12-29T07:08:55.000Z',
      text: 'IDOL Treasure bottle LIVE∼年末スペシャル∼\n@京王プラザホテル 南館5階エミネンスホール\n\nありがとうございました！\n今日はもえのちゃんがお休みだったんですけど、大晦日のライブは全員ですので、是非遊びにいらしてくださいねっ'
    };
    const day = (id, date, more = {}) => ({
      id,
      date,
      title: `IDOL Treasure bottle LIVE 京王プラザホテル 年末特大スペシャル【${id}】`,
      venue: '京王プラザホテル(新宿)',
      startTime: '10:25',
      endTime: '21:00',
      ...more
    });
    const days = [day('DAY1', '2026-12-29'), day('DAY2', '2026-12-30')];
    test('matches the day that had begun', () => {
      expect(matchDraftEvent(recap, thanks, days)?.id).toBe('DAY1');
    });
    test('needs the hall, the whole series name and one live only', () => {
      const other = (text) => matchDraftEvent(recap, { ...thanks, text }, days);
      expect(other('IDOL Treasure bottle LIVE∼年末スペシャル∼\nありがとうございました')).toBeNull();
      expect(other('IDOL Treasure bottle LIVE∼年末スペシャル∼\n@ヒルトン東京')).toBeNull();
      expect(other('IDOL LIVE∼年末スペシャル∼\n@京王プラザホテル')).toBeNull();
      expect(other('ピュアリーモンスター〜ありがとう〜\n@京王プラザホテル')).toBeNull();
      const evening = day('evening', '2026-12-29', { startTime: '15:00' });
      expect(matchDraftEvent(recap, thanks, [...days, evening])).toBeNull();
      expect(
        matchDraftEvent(recap, thanks, [
          { ...day('eve', '2026-12-28'), title: 'IDOL Treasure bottle LIVE〜前夜祭〜' }
        ])
      ).toBeNull();
    });
    test('does not take a setlist from the session that the whole heading names', () => {
      const part = (id, name) =>
        day(id, '2026-12-29', { title: `ピュアリーモンスター定期公演〜${name}の部〜【${id}】` });
      const text = 'ピュアリーモンスター定期公演〜昼の部〜\n@京王プラザホテル';
      const night = '2026-12-29T13:00:00.000Z';
      expect(
        matchDraftEvent(
          { ...recap, postedAt: night },
          { ...thanks, postedAt: night, text },
          [part('1部', '昼'), part('2部', '夜')],
          (live) => live.id === '1部'
        )?.id
      ).toBe('1部');
    });
    const read = (text) => {
      const { participation, notes } = automaticDraftCandidate(
        { entries: [], participation: [], sourceIds: [] },
        recap,
        { ...thanks, text },
        parseAutomaticSetlist(recap, { songs }),
        {
          members: [
            { id: 'moeno', name: '白城もえの', nickname: 'らきちゃん' },
            { id: 'shiori', name: '西門志織', nickname: 'おりきゃん' }
          ]
        }
      );
      return {
        absent: participation.map((item) => item.memberId),
        review: notes.includes('参加状況を確認')
      };
    };
    test.each([
      [thanks.text, ['moeno']],
      ['MCのあとの次の曲で笑いました\nらきちゃんお休みで6人でした', ['moeno']],
      ['しおりちゃんもえのちゃんお休みで5人だったんですけど', ['moeno', 'shiori']],
      ['今日も楽しかった！\n次はしおりちゃんおやすみですが27日です', []],
      ['昨日はもえのちゃんがお休みだったけど今日は全員です', []],
      ['ありがとうございました！\nおやすみなさい', []]
    ])('reads who was absent: %s', (text, absent) => {
      expect(read(text)).toEqual({ absent, review: false });
    });
    test.each([
      ['もえのちゃんがお休みだったけど、復帰しました', []],
      ['今日はこの前もえのちゃんがお休みだった曲もやりました', []],
      ['今日はもえのちゃんがお休みだったぶん、復帰ステージ', []],
      ['おかえりもえのちゃん、しおりちゃんがお休みで全員は揃わなかったけど', ['shiori']],
      ['次は27日！\nしおりちゃんお休みです', []],
      ['お休みのメンバーの分まで歌いました', []]
    ])('leaves an unclear absence to the owner: %s', (text, absent) => {
      expect(read(text)).toEqual({ absent, review: true });
    });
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

describe('event-bound announced participation', () => {
  test('new and untouched drafts retain both named absences and real notice citation', async () => {
    const event = {
      id: '500510',
      date: '2026-11-23',
      title: 'エラバレシ定期公演〜エラバレシ vs ピュアリーモンスター',
      venue: 'W:IKE329',
      detailUrl: 'https://www.eventernote.com/events/500510'
    };
    const notice = '※勝野里奈、西門志織 はお休みとなります。';
    const officialUrl = 'https://stand-up-project.jp/schedule/45609';
    const detail = `<div class="gb_events_detail_title"><h2>${event.title}</h2></div><table><tr><td>開催日時</td><td>${event.date}</td></tr><tr><td>関連リンク</td><td><a href="${officialUrl}">公式</a></td></tr><tr><td><img src="/images/events/500510.jpg"></td><td>${notice}</td></tr></table>`;
    const official = `<article><p class="title">${event.title} 秋の大運動会</p><p class="date">2026.11.23</p>${notice}</article>`;
    const catalog = {
      members: [
        { id: 'rina', name: '勝野里奈' },
        { id: 'shiori', name: '西門志織' }
      ]
    };
    const now = new Date('2026-11-24T01:00:00Z');
    const read = async (url) => (url === event.detailUrl ? detail : official);
    const fresh = await enrichEventParticipation(
      event,
      automaticEventDraft(event),
      catalog,
      read,
      now
    );
    expect(fresh.payload.performance.participation.map((item) => item.memberId)).toEqual([
      'rina',
      'shiori'
    ]);
    expect(
      fresh.payload.performance.participation.every(
        (item) => item.announcedStatus === 'absent' && item.actualStatus === 'unknown'
      )
    ).toBe(true);
    const source = fresh.payload.sources.find((source) => source.url === officialUrl);
    expect(source.excerpt).toContain(notice);
    expect(fresh.payload.performance.participation[0].evidence[0].sourceId).toBe(source.id);
    const cached = { ...event, participationDetail: fresh.detail };
    const detailOnly = await enrichEventParticipation(
      event,
      automaticEventDraft(event),
      catalog,
      async (url) =>
        url === event.detailUrl ? detail : official.replace(notice, '出演者: 安藤鈴菜'),
      now
    );
    expect(detailOnly.payload.performance.participation).toHaveLength(2);
    expect(
      detailOnly.payload.performance.participation[0].evidence.every(
        (item) =>
          detailOnly.payload.sources.find((source) => source.id === item.sourceId)?.kind ===
          'eventernote'
      )
    ).toBe(true);
    await expect(
      enrichEventParticipation(
        event,
        automaticEventDraft(event),
        catalog,
        async () => detail.replace(`<h2>${event.title}</h2>`, '<h2>別の同日公演</h2>'),
        now
      )
    ).rejects.toThrow('identity differs');
    const existing = await enrichEventParticipation(
      cached,
      fresh.payload,
      catalog,
      async () => {
        throw Error('unexpected refetch');
      },
      now
    );
    expect(existing.payload).toEqual(fresh.payload);
    const reviewed = structuredClone(fresh.payload);
    reviewed.performance.participation[0].actualStatus = 'partial';
    expect(
      (await enrichEventParticipation(cached, reviewed, catalog, read, now)).payload.performance
        .participation[0].actualStatus
    ).toBe('partial');
    await expect(
      enrichEventParticipation(
        { ...event, date: '2026-11-22' },
        automaticEventDraft(event),
        catalog,
        read,
        now
      )
    ).rejects.toThrow('identity differs');
    const missingNotice = await enrichEventParticipation(
      event,
      automaticEventDraft(event),
      catalog,
      async (url) =>
        (url === event.detailUrl ? detail : official).replaceAll(notice, '出演者: 安藤鈴菜'),
      now
    );
    expect(missingNotice.payload.performance.participation).toEqual([]);
  });
  test.each([
    ['※白城もえのはお休みとなります 【衣装ブランド】REZEN', ['moeno'], 0],
    ['※白城もえのはスケジュール都合のため欠席いたします Next☆Rico', ['moeno'], 0],
    ['※白城もえのは体調不良のため、休演いたします。', ['moeno'], 0],
    ['※塙有咲はスケジュール都合のため【2部】を欠席いたします', [], 1],
    ['※塙有咲はお休みとなりますが、2部から参加します。', [], 1],
    ['※塙有咲は第2部をスケジュール都合のため欠席いたします。', [], 1],
    ['※白城もえのは特典会を体調不良のため欠席いたします。', [], 1],
    ['※白城もえのはお休みとなります 2部から参加します', [], 1],
    ['※白城もえのはお休みとなります。※特典会のみ参加します', [], 1],
    ['【2部】※白城もえのはお休みとなります。', [], 1],
    ['※2部のみ、白城もえのはお休みとなります。', [], 1],
    ['※第2部 白城もえのは欠席いたします', [], 1],
    ['※特典会は白城もえのはお休みとなります。', [], 1],
    ['※夜公演は白城もえのが欠席いたします。', [], 1],
    ['※白城もえのはお休みとなります。ご了承ください。2部からは参加いたします。', [], 1],
    [
      '※白城もえのは体調不良のため、お休みとなります。楽しみにしてくださった皆様には申し訳ございませんが、2部からは出演いたします。',
      [],
      1
    ],
    ['※白城もえのはお休みとなります。夜公演には出演します。', [], 1],
    ['※白城もえのは1部のため欠席します', [], 1],
    ['【欠席】白城もえの', [], 1],
    ['※白城もえのは体調不良のため、出演を見合わせます。', [], 1],
    ['※白城もえのは出演できなくなりました。', [], 1],
    ['※白城もえのは出演致しません。', [], 1],
    ['※白城もえのは不在となります。', [], 1],
    ['※白城もえのは出演いたしません。', [], 1],
    ['【出演】安藤鈴菜、塙有咲、白城もえの ※体調不良の方は参加をお休みください', [], 0]
  ])('reads the announced absence in %s', async (notice, absent, unclear) => {
    const event = {
      id: '500514',
      date: '2026-12-21',
      title: 'ピュアリーモンスター・伝統の和モードチェキ会',
      venue: 'Like an Edison東京本店',
      detailUrl: 'https://www.eventernote.com/events/500514'
    };
    const detail = `<div class="gb_events_detail_title"><h2>${event.title}</h2></div><table><tr><td>開催日時</td><td>${event.date}</td></tr><tr><td><img src="/images/events/500514.jpg"></td><td>${notice}</td></tr></table>`;
    const catalog = {
      members: [
        { id: 'reina', name: '安藤鈴菜' },
        { id: 'arisa', name: '塙有咲' },
        { id: 'moeno', name: '白城もえの' }
      ]
    };
    const { payload, detail: result } = await enrichEventParticipation(
      event,
      automaticEventDraft(event),
      catalog,
      async () => detail,
      new Date('2026-12-21T01:00:00Z')
    );
    expect(payload.performance.participation.map((item) => item.memberId)).toEqual(absent);
    expect(
      payload.performance.participation.every((item) => notice.includes(item.evidence[0].quote))
    ).toBe(true);
    expect(result.unclearAbsences).toHaveLength(unclear);
    expect(result.warnings).toEqual([]);
    const reviewed = structuredClone(payload);
    for (const memberId of ['reina', 'arisa', 'moeno'])
      reviewed.performance.participation.push({ memberId, actualStatus: 'partial' });
    const again = await enrichEventParticipation(
      { ...event, participationDetail: result },
      reviewed,
      catalog,
      async () => {
        throw Error('unexpected refetch');
      },
      new Date('2026-12-21T02:00:00Z')
    );
    expect(again.detail.unclearAbsences).toEqual([]);
  });
});

describe('setlist check schedule', () => {
  test('first check runs when the event ends', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '18:30', endTime: '22:00' })).toBe(
      '2026-11-01T13:00:00.000Z'
    );
  });
  test('missing times fall back to start plus three hours, then 22:00 JST', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '18:30' })).toBe(
      '2026-11-01T12:30:00.000Z'
    );
    expect(nextSetlistCheck({ date: '2026-11-01' })).toBe('2026-11-01T13:00:00.000Z');
  });
  test('overnight event waits until its next-day ending', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00', endTime: '02:00' })).toBe(
      '2026-11-01T17:00:00.000Z'
    );
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00', endTime: '08:00' })).toBe(
      '2026-11-01T23:00:00.000Z'
    );
  });
  test('single-digit and past-midnight hours are accepted', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '9:00', endTime: '11:00' })).toBe(
      '2026-11-01T02:00:00.000Z'
    );
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '22:00', endTime: '25:00' })).toBe(
      '2026-11-01T16:00:00.000Z'
    );
  });
  test('the untouched draft of a moved live follows its new date, hall and times', () => {
    const announced = {
      id: '1',
      title: '新春大感謝祭ライブ',
      venue: 'Zepp Haneda',
      date: '2027-01-02',
      detailUrl: 'https://www.eventernote.com/events/1',
      doorsTime: '17:00',
      startTime: '18:00'
    };
    const draft = automaticEventDraft(announced);
    expect(movedDraft(draft, announced)).toBeNull();

    const now = {
      ...announced,
      venue: '豊洲PIT',
      date: '2027-01-03',
      startTime: '13:00',
      moved: ['date', 'venue', 'startTime']
    };
    delete now.doorsTime;
    const moved = movedDraft(draft, now);
    expect(moved.event).toMatchObject({
      id: draft.event.id,
      date: '2027-01-03',
      venueName: '豊洲PIT',
      startsAt: '2027-01-03T13:00:00+09:00'
    });
    expect(moved.event.doorsAt).toBeUndefined();
    expect(matchDoubts(now, moved.event)).toEqual([]);
    expect(moved.sources).toHaveLength(1);
    expect(moved.sources[0].id).not.toBe(draft.sources[0].id);
    expect(moved.performance.sourceIds).toEqual([moved.sources[0].id]);
    for (const { sourceId, quote } of moved.event.evidence) {
      expect(sourceId).toBe(moved.sources[0].id);
      expect(moved.sources[0].excerpt).toContain(quote);
    }
    expect(movedDraft(moved, now)).toBeNull();
  });
  test('what the owner corrected in the draft stays until the listing itself says something else', () => {
    const announced = {
      id: '1',
      title: '新春大感謝祭ライブ 【1部】',
      venue: 'Zepp Haneda (TOKYO)',
      date: '2027-01-02',
      detailUrl: 'https://www.eventernote.com/events/1',
      startTime: '18:00'
    };
    const draft = automaticEventDraft(announced);
    draft.event.title = '新春大感謝祭ライブ 第1部';
    draft.event.venueName = 'Zepp Haneda';
    expect(movedDraft(draft, announced)).toBeNull();

    const later = { ...announced, startTime: '18:30', moved: ['startTime'] };
    expect(movedDraft(draft, later).event).toMatchObject({
      title: '新春大感謝祭ライブ 第1部',
      venueName: 'Zepp Haneda',
      startsAt: '2027-01-02T18:30:00+09:00'
    });
    const elsewhere = { ...announced, venue: '豊洲PIT', moved: ['venue'] };
    expect(movedDraft(draft, elsewhere).event).toMatchObject({
      title: '新春大感謝祭ライブ 第1部',
      venueName: '豊洲PIT',
      date: '2027-01-02'
    });
  });
  test('doors and start past midnight or with one digit become real moments', () => {
    const draft = (doorsTime, startTime) =>
      automaticEventDraft({
        id: '1',
        title: 'カウントダウンライブ',
        venue: 'Zepp Haneda',
        date: '2026-12-31',
        detailUrl: 'https://www.eventernote.com/events/1',
        doorsTime,
        startTime
      }).event;
    expect(draft('23:30', '24:30')).toMatchObject({
      doorsAt: '2026-12-31T23:30:00+09:00',
      startsAt: '2027-01-01T00:30:00+09:00'
    });
    expect(draft('9:00', '9:30').startsAt).toBe('2026-12-31T09:30:00+09:00');
  });
  test('ambiguous overnight event is not silently scheduled', () => {
    expect(nextSetlistCheck({ date: '2026-11-01', startTime: '23:00' })).toBeNull();
  });
  test('misses retry hourly overnight, then every six hours, then stop after three days', () => {
    const due = '2026-11-01T13:00:00.000Z';
    expect(retryAfterMiss(due, new Date('2026-11-01T14:01:00Z'))).toBe('2026-11-01T14:51:00.000Z');
    expect(retryAfterMiss(due, new Date('2026-11-02T04:01:00Z'))).toBe('2026-11-02T10:01:00.000Z');
    expect(retryAfterMiss(due, new Date('2026-11-04T13:00:00Z'))).toBeNull();
  });
});
