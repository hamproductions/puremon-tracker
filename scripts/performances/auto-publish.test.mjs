import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { createDatabase } from '../../server/db.mjs';
import { createTestPool } from '../../server/testDatabase.mjs';
import { autoPublishBlockers, isAutoPublished, sameSetlist } from './auto-publish.mjs';
import { matchDoubts, parseAutomaticSetlist } from './automation-core.mjs';
import { runAutomaticUpdate } from './automation.mjs';

const ADMIN = '22222222-2222-4222-8222-222222222222';
const EMAIL = 'bot@example.test';
const REINA = '731488799830642688';
const TITLES = ['しゅがぴゅあ', '教えてダーウィン', 'Secret Story'];
const NOW = new Date('2026-12-26T12:00:00Z');
const realFetch = globalThis.fetch;
let pool;
let database;
let tweets = [];

const event = (id, title) => ({ id, title, venue: 'Zepp Haneda (TOKYO)', date: '2026-12-26' });
const events = [
  event('900001', '年末大感謝祭ライブ'),
  event('900002', '冬の大感謝祭ステージ'),
  event('900003', '夜の大感謝祭スペシャル'),
  event('900004', '静かな大感謝祭ナイト')
];
const newYear = (id, title, date) => ({
  id,
  title,
  venue: 'Zepp Haneda (TOKYO)',
  date,
  times: '開場 17:00 開演 18:00 終演 20:00'
});
const lives = [
  ...events,
  newYear('900031', '年越し大感謝祭ライブ', '2026-12-31'),
  newYear('900101', '年越し大感謝祭ライブ', '2027-01-01')
];
const tweet = (id, text, parent, at = '2026-12-26T04:35:40Z') => ({
  id,
  text,
  created_timestamp: Date.parse(at) / 1000,
  author: { id: REINA },
  replying_to: parent ? { status: parent } : null
});
const post = (id, live, lines, at) => [
  tweet(`${id}1`, `${live.title}\n@ Zepp Haneda\nありがとうございました！`, undefined, at),
  tweet(`${id}2`, ['#ピュアモンセトリ', ...lines].join('\n'), `${id}1`, at)
];

function listing() {
  const items = lives
    .map(
      ({
        id,
        title,
        venue,
        date,
        times = '開場 10:00 開演 10:30 終演 13:00'
      }) => `<li class="clearfix"><p class="day6">${date}</p>
        <h4><a href="/events/${id}">${title}</a></h4>
        <div class="place">会場: ${venue}</div>
        <div class="place">${times}</div>`
    )
    .join('');
  return `ピュアリーモンスターのイベント<ul class="gb_event_list">${items}
    <li class="clearfix"><p class="day6">2026-12-01</p><h4><a href="/events/1">過去</a></h4></ul>`;
}

const detail = ({ title, date }) => `<div class="gb_events_detail_title"><h2>${title}</h2></div>
  <table><tr><td>開催日時</td><td>${date}</td></tr></table>`;

function answer(input) {
  const url = new URL(input);
  if (url.hostname === 'api.fxtwitter.com') {
    if (url.pathname.includes('/status/')) {
      const status = tweets.find(({ id }) => url.pathname.endsWith(`/${id}`));
      return status ? Response.json({ status }) : new Response('', { status: 400 });
    }
    const results = url.pathname.includes(REINA) ? tweets : [];
    return Response.json({ results, cursor: {} });
  }
  if (url.hostname === 'stand-up-project.jp')
    return new Response('<section class="archive_schedule"><dl></dl></section>');
  if (url.hostname !== 'www.eventernote.com') throw new Error(`Unexpected request to ${url}`);
  const live = lives.find(({ id }) => url.pathname === `/events/${id}`);
  return new Response(live ? detail(live) : listing());
}

const run = (options) => runAutomaticUpdate({ now: NOW, database, force: true, ...options });
const visible = async () =>
  (await database.asVisitor((db) => db.rpc('get_performance_catalog'))).performances.filter(
    ({ status }) => status === 'published'
  );
const admin = (name, args) => database.asUser(ADMIN, (db) => db.rpc(name, args));
const reset = () =>
  database.query(
    `update public.performance_automation_jobs set status = 'pending', retry_at = null, attempts = 0`
  );

async function seedSongs() {
  const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const saved = await admin('save_performance_draft', {
    p_expected_revision: null,
    p_payload: {
      event: {
        id: id(1),
        title: '過去公演',
        date: '2026-01-01',
        venueName: '会場',
        region: '',
        format: 'unknown',
        organizerRole: 'unknown',
        occasions: [],
        access: 'unknown',
        status: 'completed',
        version: 0,
        evidence: []
      },
      performance: {
        id: id(2),
        eventId: id(1),
        label: '',
        status: 'draft',
        revisionId: null,
        revisionNumber: 0,
        participation: [],
        durationBasis: 'unknown',
        completeness: 'unknown',
        sourceSlots: [],
        sourceIds: [],
        evidence: [],
        notes: '',
        entries: TITLES.map((title, index) => ({
          id: `00000000-0000-4000-8000-0000000001${index}0`,
          position: index + 1,
          kind: 'song',
          songId: `00000000-0000-4000-8000-0000000002${index}0`,
          rawTitle: title,
          lengthVariant: 'full',
          arrangement: '',
          coverStatus: 'original',
          section: 'main',
          memberIds: [],
          artistIds: [],
          medleyGroup: '',
          evidence: [],
          tags: []
        }))
      },
      songs: TITLES.map((title, index) => ({
        id: `00000000-0000-4000-8000-0000000002${index}0`,
        title,
        aliases: [],
        repertoire: 'original'
      })),
      artists: [],
      sources: [],
      costumes: [],
      expectedEventVersion: 0
    }
  });
  await admin('publish_performance_revision', { p_revision_id: saved.revisionId });
}

beforeAll(async () => {
  process.env.PERFORMANCE_AUTOMATION_EMAIL = EMAIL;
  const testPool = await createTestPool();
  pool = testPool.pool;
  database = createDatabase(pool);
  await database.query('insert into public.auth_users (id, name, email) values ($1, $2, $3)', [
    ADMIN,
    'Bot',
    EMAIL
  ]);
  await database.query(
    `insert into public.profiles (id, is_admin) values ($1, true)
     on conflict (id) do update set is_admin = true`,
    [ADMIN]
  );
  await database.query(
    `insert into public.members (id, name) values ('reina', '安藤鈴菜') on conflict do nothing`
  );
  await seedSongs();
  globalThis.fetch = async (input) => answer(input);
});

afterEach(reset);
afterAll(async () => {
  globalThis.fetch = realFetch;
  delete process.env.PERFORMANCE_AUTOMATION_EMAIL;
  await pool?.end();
});

describe('publishing setlists without a review', () => {
  test('nothing goes online while the switch is off', async () => {
    tweets = post('91', events[0], TITLES);
    const cleared = [];
    const result = await run({ onPublish: () => cleared.push(1) });
    expect(result.error).toBe('');
    expect(result.drafted).toHaveLength(1);
    expect(result.published).toEqual([]);
    expect(cleared).toEqual([]);
    expect(await visible()).toHaveLength(1);
  });

  test('a clean post goes online with a mark, an unclear one stays a draft', async () => {
    tweets = [
      ...post('92', events[1], [TITLES[0], `${TITLES[1]}(1half)`, 'MC', TITLES[2]]),
      ...post('93', events[2], [TITLES[0], '知らない曲'])
    ];
    let cleared = 0;
    const result = await run({ autoPublish: true, onPublish: () => (cleared += 1) });
    expect(result.error).toBe('');
    expect(result.published).toHaveLength(1);
    expect(cleared).toBe(1);
    const online = (await visible()).filter(isAutoPublished);
    expect(online.map(({ id }) => id)).toEqual(result.published);
    expect(online[0].entries.map((entry) => [entry.rawTitle, entry.lengthVariant])).toEqual([
      ['しゅがぴゅあ', 'full'],
      ['教えてダーウィン', 'half'],
      ['MC', 'full'],
      ['Secret Story', 'full']
    ]);
  });

  test('a later post with the same songs removes the mark, a different one asks the owner', async () => {
    const lines = [TITLES[0], `${TITLES[1]}(1half)`, 'MC', TITLES[2]];
    tweets = post('94', events[1], lines.slice(0, 2));
    const differs = await run({ autoPublish: true });
    expect(differs.confirmed).toEqual([]);
    expect((await visible()).filter(isAutoPublished)).toHaveLength(1);
    await run({ autoPublish: true });
    const [job] = await database.json(
      `select last_error from public.performance_automation_jobs where external_event_id = '900002'`
    );
    expect(job.last_error).toStartWith('Another setlist post differs');
    await reset();
    tweets = post('95', events[1], lines.toSpliced(2, 1));
    const same = await run({ autoPublish: true });
    expect(same.error).toBe('');
    expect(same.confirmed).toHaveLength(1);
    expect((await visible()).filter(isAutoPublished)).toEqual([]);
    expect(await visible()).toHaveLength(2);
  });

  test('a setlist that was taken back does not come back', async () => {
    const id = (await visible()).find(({ entries }) => entries.length === 4).id;
    await admin('unpublish_performance', { p_performance_id: id });
    tweets = post('96', events[1], [TITLES[0], `${TITLES[1]}(1half)`, 'MC', TITLES[2]]);
    const result = await run({ autoPublish: true });
    expect(result.published).toEqual([]);
    expect(await visible()).toHaveLength(1);
  });
});

describe('lives with the same title on 31 December and 1 January', () => {
  const [, , , , dec31, jan1] = lives;
  const at = (now, options) => run({ now: new Date(now), autoPublish: true, ...options });
  const online = async () => {
    const { events: all, performances } = await database.asVisitor((db) =>
      db.rpc('get_performance_catalog')
    );
    return performances
      .filter(({ status }) => status === 'published')
      .map(({ eventId }) => all.find(({ id }) => id === eventId))
      .filter(({ title }) => title === dec31.title)
      .map(({ date }) => date);
  };

  test('a setlist posted the next morning goes online under the evening it was played', async () => {
    tweets = [];
    expect((await at('2026-12-31T21:05:00+09:00')).published).toEqual([]);
    tweets = post('97', dec31, TITLES, '2027-01-01T10:01:00+09:00');
    const result = await at('2027-01-01T11:05:00+09:00');
    expect(result.error).toBe('');
    expect(result.published).toHaveLength(1);
    expect(await online()).toEqual(['2026-12-31']);
  });

  test('the same songs again on the second evening wait for a look', async () => {
    tweets = post('98', jan1, TITLES, '2027-01-01T21:30:00+09:00');
    const result = await at('2027-01-01T22:05:00+09:00');
    expect(result.published).toEqual([]);
    expect(result.confirmed).toEqual([]);
    expect(result.reviewNeeded).toContain('982');
    expect(await online()).toEqual(['2026-12-31']);
  });

  test('a setlist of its own goes online under the second evening', async () => {
    tweets = post('99', jan1, TITLES.slice(1), '2027-01-01T21:40:00+09:00');
    const result = await at('2027-01-01T22:05:00+09:00');
    expect(result.error).toBe('');
    expect(result.published).toHaveLength(1);
    expect((await online()).sort()).toEqual(['2026-12-31', '2027-01-01']);
  });
});

test('a live without a start time, or moved after its draft was made, waits for the owner', () => {
  const live = { date: '2027-01-01', venue: '会場', startTime: '18:00' };
  const draft = { date: '2027-01-01', venueName: '会場', startsAt: '2027-01-01T09:00:00Z' };
  expect(matchDoubts(live, draft)).toEqual([]);
  expect(matchDoubts({ ...live, startTime: null }, draft)).toHaveLength(1);
  expect(matchDoubts({ ...live, date: '2027-01-02' }, draft)).toHaveLength(1);
  expect(matchDoubts({ ...live, venue: '別の会場' }, draft)).toHaveLength(1);
  expect(matchDoubts({ ...live, startTime: '13:00' }, draft)).toHaveLength(1);
});

test('posts with several blocks, pictures, attendance notes or a second post wait for the owner', () => {
  const songs = TITLES.map((title, index) => ({
    id: String(index),
    title,
    aliases: [],
    repertoire: 'original'
  }));
  const blockers = (lines, extra = {}, mediaUrls = []) => {
    const source = { id: '1', text: ['#ピュアモンセトリ', ...lines].join('\n'), mediaUrls };
    return autoPublishBlockers({
      post: source,
      extraction: parseAutomaticSetlist(source, { songs }),
      candidate: { notes: '' },
      ...extra
    }).length;
  };
  expect(blockers(TITLES)).toBe(0);
  expect(blockers(['①', TITLES[0], '②', TITLES[1]])).toBe(1);
  expect(blockers(TITLES, {}, ['https://pbs.twimg.com/a.jpg'])).toBe(1);
  expect(blockers(TITLES, { candidate: { notes: 'x\n参加状況を確認: 6人での出演' } })).toBe(1);
  expect(blockers(TITLES, { warnings: ['official page differs'] })).toBe(1);
  expect(blockers(TITLES, { posts: 2 })).toBe(1);
  expect(blockers(['MC'])).toBe(1);
});

test('the same songs in another order or length are a different setlist', () => {
  const entry = (songId, position, lengthVariant = 'full') => ({
    kind: 'song',
    songId,
    position,
    lengthVariant
  });
  const list = [entry('a', 1), entry('b', 2)];
  expect(sameSetlist(list, [entry('b', 2), entry('a', 1)])).toBe(true);
  expect(sameSetlist(list, [entry('b', 1), entry('a', 2)])).toBe(false);
  expect(sameSetlist(list, [entry('a', 1), entry('b', 2, 'half')])).toBe(false);
});
