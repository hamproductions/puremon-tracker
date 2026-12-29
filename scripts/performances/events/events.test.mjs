import { describe, expect, test } from 'bun:test';
import events from '../../../data/performances/group-events.json';
import nonLive from '../../../data/performances/non-live-events.json';
import { eventKind, seriesName } from './kind.mjs';
import { EVENT_KINDS, isNeverLive } from './kinds.mjs';
import { matchOfficial, similarity } from './match.mjs';
import { announcedTimes, parseAnnouncement, parseSchedule } from './official.mjs';
import { eventRow, statusOf } from './rows.mjs';

const kindOf = (title, more) => eventKind({ title, ...more }).kind;

describe('the kind of an event', () => {
  test('comes from the words of its title', () => {
    for (const [title, kind] of [
      ['ピュアリーモンスター・伝統の和モードチェキ会', 'cheki'],
      ['ねむねむあいどるとーく vol.10〜年末スペシャル！〜', 'talk'],
      ['朗読劇｢Welcome Stage~｣', 'reading'],
      ['ピュアリーモンスター8thシングル｢しゅがぴゅあ｣発売記念ネットサイン会', 'sign'],
      ['@JAM EXPO 2026 アイドル大運動会 29日 1部', 'sports'],
      ['｢石飛恵里花 Birthday 配信｣', 'stream'],
      ['菅原もも BirthdayLive2027', 'live'],
      ['桃井はるこワンマンライブ', 'live'],
      ['「しゅがぴゅあ」リリースイベント', 'release'],
      ['コミックマーケット96', 'event']
    ])
      expect([title, kindOf(title)]).toEqual([title, kind]);
  });

  test('a live in the program keeps the search for a setlist', () => {
    expect(kindOf('ピュアモンチェキ会', { text: '内容：ミニライブ＆チェキ会' })).toBe('live');
    expect(kindOf('「しゅがぴゅあ」リリースイベント', { text: '【内容】ミニライブ&特典会' })).toBe(
      'live'
    );
    expect(isNeverLive('release')).toBe(false);
    expect(isNeverLive('event')).toBe(false);
    expect(isNeverLive(undefined)).toBe(false);
  });

  test('a live on a disc or a radio show with that word is no live', () => {
    expect(kindOf('『ワンマンライブ｢卒業ライブ｣』Blu-ray発売記念リリースイベント')).toBe('release');
    expect(kindOf('｢のざP・駒形友梨のライブドッグ！｣', { officialTag: 'メディア出演' })).toBe(
      'media'
    );
  });

  test('a later date of a series with setlists is a live', () => {
    const liveSeries = new Set([seriesName('MARQUEE祭mini Vol.364')]);
    expect(kindOf('MARQUEE祭mini Vol.372 (2027/02/06)', { liveSeries })).toBe('live');
    expect(kindOf('MARQUEE祭mini Vol.372 (2027/02/06)')).toBe('event');
    expect(seriesName('ピュアリーモンスター 2027')).toBe('');
  });

  test('is only called what the site has a word for', () => {
    expect(events.filter(({ kind }) => !EVENT_KINDS[kind])).toEqual([]);
    for (const { externalEventId } of nonLive.exclusions)
      expect(isNeverLive(events.find((item) => item.eventernoteId === externalEventId).kind)).toBe(
        true
      );
  });
});

const entry = (id, groups, tag, title, place) => `<li><div><p class="cats">${groups
  .map((name) => `<a href="x">${name}</a>`)
  .join('')}</p></div><div><a href="https://stand-up-project.jp/schedule/${id}">
  <p class="tag hostevent">${tag}</p><p class="title">${title}</p>${place ? `<p class="place">at ${place}</p>` : ''}</a></div></li>`;
const schedule = (...days) =>
  `<section class="sub archive archive_schedule"><dl>${days
    .map(
      ([date, ...entries]) =>
        `<dt><p class="date"><span class="year">${date.slice(0, 4)}.</span>${date.slice(5)}<span>(火)</span></p></dt><dd><ul>${entries.join('')}</ul></dd>`
    )
    .join('')}</dl></section>`;

describe('the official schedule', () => {
  test('gives the entries of the group only', () => {
    const html = schedule(
      [
        '2026.12.29',
        entry(1, ['エラバレシ'], '主催イベント', '別のグループ', 'A'),
        entry(
          2,
          ['エラバレシ', 'ピュアリーモンスター'],
          'ゲストイベント',
          'Baby&#8217;z トーク(〜01.07)',
          'LOFT &amp; A'
        )
      ],
      ['2027.01.03', entry(3, ['ピュアリーモンスター'], 'メディア出演', 'ラジオ')]
    );
    expect(parseSchedule(html)).toEqual([
      {
        id: '2',
        date: '2026-12-29',
        title: 'Baby’z トーク',
        endDate: '2027-01-07',
        venue: 'LOFT & A',
        tag: 'ゲストイベント',
        groups: ['エラバレシ', 'ピュアリーモンスター']
      },
      {
        id: '3',
        date: '2027-01-03',
        title: 'ラジオ',
        endDate: null,
        venue: '',
        tag: 'メディア出演',
        groups: ['ピュアリーモンスター']
      }
    ]);
    expect(() => parseSchedule('<html>maintenance</html>')).toThrow('has changed');
  });

  test('gives times only when they are clear', () => {
    expect(announcedTimes('【時間】開場13:00／開演13:15')).toEqual({
      doorsTime: '13:00',
      startTime: '13:15'
    });
    expect(announcedTimes('16:00 open / 16:30 start')).toEqual({
      doorsTime: '16:00',
      startTime: '16:30'
    });
    expect(announcedTimes('1部 開演12:00 2部 開演17:00').startTime).toBeNull();
    expect(
      parseAnnouncement(
        '<article><div class="content"><p class="cats"><a>X</a></p>一行目<br />二行目<div id="ps"></div></div></article>'
      )
    ).toBe('一行目\n二行目');
  });

  test('is joined with Eventernote by day, title, hall and part', () => {
    const event = {
      id: '1',
      date: '2026-02-01',
      title: '「しゅがぴゅあ」リリースイベント at タワーレコード新宿店【1部】',
      venue: 'タワーレコード新宿店'
    };
    const here = {
      id: '10',
      date: '2026-02-01',
      title: 'しゅがぴゅあリリースイベント',
      venue: 'タワーレコード新宿店'
    };
    const elsewhere = { ...here, id: '11', venue: 'HMV渋谷' };
    expect(matchOfficial([event], [elsewhere, here]).get('1').entry.id).toBe('10');
    expect(similarity({ ...here, title: `${here.title}【2部】` }, event)).toBe(0);
    expect(similarity({ ...here, date: '2026-02-02' }, event)).toBe(0);
  });

  test('says what was called off', () => {
    expect(statusOf('【開催中止】ライブ')).toBe('cancelled');
    expect(statusOf('ライブ', '【延期】ライブ')).toBe('postponed');
    expect(statusOf('【振替】ライブ')).toBe('scheduled');
    expect(statusOf('【エラバレシ出演辞退】ライブ')).toBe('scheduled');
    const official = parseSchedule(
      schedule([
        '2027.01.03',
        entry(3, ['ピュアリーモンスター'], '主催イベント', '【公演中止】トーク会', 'A')
      ])
    )[0];
    expect(eventRow({ official, announcement: '出演：安藤鈴菜\n※塙有咲は欠席' })).toMatchObject({
      title: 'トーク会',
      status: 'cancelled',
      kind: 'talk',
      performers: ['ピュアリーモンスター', '安藤鈴菜']
    });
  });
});

test('the collected events are complete and carry a source each', () => {
  expect(events).toHaveLength(1628);
  expect(new Set(events.map(({ id }) => id)).size).toBe(events.length);
  expect(events.filter((item) => !item.eventernoteId && !item.officialId)).toEqual([]);
});
