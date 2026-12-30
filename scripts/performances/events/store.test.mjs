import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import events from '../../../data/performances/group-events.json';
import { createDatabase } from '../../../server/db.mjs';
import { createTestPool } from '../../../server/testDatabase.mjs';
import { importEvents } from './import.mjs';
import { refreshGroupEvents } from './refresh.mjs';
import { eventUuid } from './rows.mjs';
import { NOT_A_LIVE } from './store.mjs';

const DRAFT = '11111111-1111-4111-8111-111111111111';
const LIVE = '33333333-3333-4333-8333-333333333333';
const SHOWN = '55555555-5555-4555-8555-555555555555';
const NOW = new Date('2026-12-30T03:00:00+09:00');
/** A day in Japan, counted from the day of the test, because the database asks its own clock. */
const day = (days) =>
  new Date(Date.now() + 9 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
let pool;
let exec;
let database;
const visitor = (name, args) => database.asVisitor((db) => db.rpc(name, args));

beforeAll(async () => {
  ({ pool, exec } = await createTestPool());
  database = createDatabase(pool);
  const snapshot = (id, title, date) =>
    JSON.stringify({
      id,
      title,
      date,
      venue: '会場',
      startTime: '18:00',
      detailUrl: `https://www.eventernote.com/events/${id}`
    });
  const performance = (id, event, eventernote, status) => `
    insert into public.performance_events (id) values ('${event}');
    insert into public.performance_event_versions (event_id, version, snapshot) values ('${event}', 0, '{}');
    insert into public.performances (id, event_id) values ('${id}', '${event}');
    insert into public.performance_revisions (id, performance_id, event_id, revision_number, status, event_snapshot, performance_snapshot)
    values ('${id}', '${id}', '${event}', 1, '${status}', '{"status":"scheduled","eventernoteUrl":"https://www.eventernote.com/events/${eventernote}"}', '{}');`;
  await exec(`
    ${performance(DRAFT, '22222222-2222-4222-8222-222222222222', '500514', 'draft')}
    ${performance(LIVE, '44444444-4444-4444-8444-444444444444', '503591', 'draft')}
    ${performance(SHOWN, '66666666-6666-4666-8666-666666666666', '502856', 'published')}
    update public.performances set current_revision_id = id where id = '${SHOWN}';
    insert into public.performance_automation_jobs (external_event_id, event_snapshot, due_at, performance_id, status) values
      ('500514', '${snapshot('500514', '和モードチェキ会', day(-9))}', now(), '${DRAFT}', 'review_needed'),
      ('503591', '${snapshot('503591', 'ピュアリーモンスター 2026大晦日スペシャル', day(1))}', now(), '${LIVE}', 'pending');
    insert into public.collections (id, title, kind, release_date) values ('shiki', '和モード', 'flat', '${day(-9)}');`);
});
afterAll(() => pool.end());

test('before the import the coming lives are what they were', async () => {
  expect(
    (await visitor('get_upcoming_performances')).map(({ id, waiting, page }) => [id, waiting, page])
  ).toEqual([
    [DRAFT, true, false],
    [LIVE, true, false]
  ]);
  expect(await visitor('get_group_events', { p_year: null })).toEqual([]);
});

test('the import says first what it does, and a second run changes nothing', async () => {
  const catalog = await visitor('get_performance_catalog');
  const dry = await importEvents(database, events);
  expect([dry.plan.insert.length, dry.jobs]).toEqual([1628, 1]);
  expect(
    (await database.query('select count(*)::int as n from public.group_events')).rows[0].n
  ).toBe(0);
  await importEvents(database, events, { apply: true });
  const again = await importEvents(database, events, { apply: true });
  expect(again.plan).toEqual({ insert: [], update: [], same: 1628, kept: 0 });
  expect(
    (await database.query('select count(*)::int as n from public.group_events')).rows[0].n
  ).toBe(1628);
  expect(await visitor('get_performance_catalog')).toEqual(catalog);
  await exec(`update public.group_events set date = '${day(-9)}' where id = '${DRAFT}';
    update public.group_events set date = '${day(1)}' where id = '${LIVE}'`);
});

test('marks stay with an event, and a setlist hides its double', async () => {
  const all = await visitor('get_group_events', { p_year: null });
  const ids = new Set(all.map(([id]) => id));
  expect(ids.has(DRAFT)).toBe(true);
  expect(ids.has(LIVE)).toBe(true);
  expect(ids.has(SHOWN)).toBe(false);
  expect(
    all.filter(([, date, , , , , status = 'scheduled']) => date < day(0) && status !== 'scheduled')
  ).toEqual([]);
});

test('an event that is no live loses its search for a setlist and stays among the dates', async () => {
  const [job] = await database.select(
    'performance_automation_jobs',
    ['status', 'last_error'],
    'external_event_id',
    ['500514']
  );
  expect(job).toEqual({ status: 'cancelled', last_error: NOT_A_LIVE });
  const dates = await visitor('get_upcoming_performances');
  expect(dates.find(({ id }) => id === DRAFT)).toMatchObject({
    kind: 'cheki',
    waiting: false,
    page: true
  });
  expect(dates.find(({ id }) => id === LIVE)).toMatchObject({
    kind: 'live',
    waiting: true,
    page: true
  });
  expect(dates.filter(({ id }) => id === LIVE)).toHaveLength(1);
  expect(dates.map(({ date }) => date)).toEqual(dates.map(({ date }) => date).sort());
});

test('an event page has its sources, who takes part and the cards of the day', async () => {
  expect(await visitor('get_group_event', { p_id: DRAFT })).toMatchObject({
    eventernoteId: '500514',
    officialId: '45639',
    kind: 'cheki',
    startTime: '19:20',
    collections: [{ id: 'shiki', title: '和モード' }]
  });
  expect(
    await visitor('get_group_event', { p_id: '99999999-9999-4999-8999-999999999999' })
  ).toBeNull();
});

test('the site starts with its first setlist and keeps older events to itself', async () => {
  const shown = await visitor('get_group_events', { p_year: null });
  expect(shown.every(([, date]) => date >= '2025-10-17')).toBe(true);
  expect(shown.some(([, date]) => date.startsWith('2025'))).toBe(true);
  expect(await visitor('get_group_events', { p_year: 2024 })).toEqual([]);
  const { events: rows, olderYears } = await visitor('get_recent_group_events');
  expect(rows.every(([, date]) => date >= '2025-10-17')).toBe(true);
  expect(olderYears.every(({ year }) => year >= 2025)).toBe(true);
  const old = events.filter(({ date, kind }) => date < '2025-10-17' && kind === 'cheki');
  expect(old.length).toBeGreaterThan(0);
  for (const { id } of old) expect(await visitor('get_group_event', { p_id: id })).toBeNull();
});

test('the list brings the present year and counts the older ones', async () => {
  const { fromYear, events: rows, olderYears } = await visitor('get_recent_group_events');
  const all = await visitor('get_group_events', { p_year: null });
  const older = olderYears.reduce((sum, { lives, media }) => sum + lives + media, 0);
  expect(rows.length + older).toBe(all.length);
  expect(
    rows.every(
      ([, date, kind]) => Number(date.slice(0, 4)) >= fromYear || !['live', 'media'].includes(kind)
    )
  ).toBe(true);
  const year = olderYears.at(-1).year;
  const opened = await visitor('get_group_events', { p_year: year });
  expect(opened.every(([, date]) => date.startsWith(String(year)))).toBe(true);
});

const listing = (id, title, date, more = {}) => ({
  id,
  title,
  date,
  venue: '会場',
  doorsTime: null,
  startTime: '18:00',
  endTime: null,
  detailUrl: `https://www.eventernote.com/events/${id}`,
  ...more
});
const schedule = (...entries) =>
  `<section class="archive_schedule"><dl>${entries
    .map(
      ([
        id,
        date,
        tag,
        title
      ]) => `<dt><p class="date">${date.replaceAll('-', '.')}</p></dt><dd><ul><li>
    <p class="cats"><a>ピュアリーモンスター</a></p><a href="https://stand-up-project.jp/schedule/${id}">
    <p class="tag x">${tag}</p><p class="title">${title}</p><p class="place">at 会場</p></a></li></ul></dd>`
    )
    .join('')}</dl></section>`;

test('the daily search adds, moves, joins and takes away', async () => {
  await exec('delete from public.group_events');
  let entries = [
    ['70001', '2027-01-20', 'ゲストイベント', 'ねむねむとーく vol.11'],
    ['70002', '2027-01-25', '主催イベント', '春の特別な集まり']
  ];
  let isUp = true;
  const reads = [];
  const read = async (url) => {
    reads.push(url);
    if (url === 'https://stand-up-project.jp/schedule/') {
      if (!isUp) throw new Error('HTTP 503');
      return schedule(...entries);
    }
    if (url.includes('stand-up-project'))
      return '<article><div class="content">開演19:30<div id="ps"></div></div></article>';
    const id = url.match(/\d+$/)[0];
    return `<div class="gb_events_detail_title"><h2>${id}</h2></div><table><tr><td>出演者</td><td><li>ピュアリーモンスター</li><li>安藤鈴菜</li></td></tr></table>`;
  };
  const refresh = (discovered) =>
    refreshGroupEvents({ database, discovered, catalog: { events: [] }, read, now: NOW });
  const stored = async () =>
    Object.fromEntries(
      (await database.json('select * from public.group_events')).map((row) => [row.title, row])
    );

  const live = listing('900001', '新春ライブ', '2027-01-10');
  expect(await refresh([live])).toMatchObject({ added: 3, changed: 0, removed: 0, errors: [] });
  let rows = await stored();
  expect(rows['ねむねむとーく vol.11']).toMatchObject({
    kind: 'talk',
    start_time: '19:30',
    official_id: '70001'
  });
  expect(rows['新春ライブ']).toMatchObject({
    kind: 'live',
    performers: ['ピュアリーモンスター', '安藤鈴菜']
  });
  const talkId = rows['ねむねむとーく vol.11'].id;
  expect(talkId).toBe(eventUuid('official', '70001'));

  reads.length = 0;
  expect(await refresh([live])).toMatchObject({ added: 0, changed: 0, removed: 0 });
  expect(reads).toEqual(['https://stand-up-project.jp/schedule/']);

  const talk = listing('900002', 'ねむねむとーく vol.11', '2027-01-20');
  entries = [entries[0], ['70002', '2027-01-26', '主催イベント', '【開催延期】春の特別な集まり']];
  expect(await refresh([{ ...live, date: '2027-01-11' }, talk])).toMatchObject({
    added: 0,
    changed: 3
  });
  rows = await stored();
  expect(rows['ねむねむとーく vol.11']).toMatchObject({
    id: talkId,
    eventernote_id: '900002',
    official_id: '70001'
  });
  expect(rows['新春ライブ'].date).toBe('2027-01-11');
  expect(rows['春の特別な集まり']).toMatchObject({ status: 'postponed', date: '2027-01-26' });

  isUp = false;
  expect(await refresh([talk])).toMatchObject({
    removed: 0,
    errors: ['Official schedule: HTTP 503']
  });
  isUp = true;
  expect(await refresh([talk])).toMatchObject({ removed: 1 });
  rows = await stored();
  expect(rows['新春ライブ'].status).toBe('removed');
  expect(
    (await visitor('get_upcoming_performances')).some(({ title }) => title === '新春ライブ')
  ).toBe(false);

  expect(await refresh([{ ...live, date: '2027-01-11' }, talk])).toMatchObject({
    changed: 1,
    removed: 0
  });
  expect((await stored())['新春ライブ'].status).toBe('scheduled');
});

test('a later import leaves alone what the daily search has changed', async () => {
  const row = events.find((item) => item.eventernoteId === '506324');
  await exec('delete from public.group_events');
  await importEvents(database, [row], { apply: true });
  await exec(
    `update public.group_events set date = '2027-03-07', listed = '{"eventernote":"newer"}'`
  );
  const { plan } = await importEvents(database, [row], { apply: true });
  expect(plan).toEqual({ insert: [], update: [], same: 0, kept: 1 });
  await exec(
    `update public.group_events set kind = 'event', listed = '${JSON.stringify(row.listed)}'`
  );
  expect((await importEvents(database, [row], { apply: true })).plan.update).toHaveLength(1);
});

test('the way back of the start brings the older events again', async () => {
  await importEvents(database, events, { apply: true });
  await exec(
    readFileSync(
      join(import.meta.dir, '../../../supabase/rollback/0025_group_events_start.sql'),
      'utf8'
    )
  );
  expect((await visitor('get_group_events', { p_year: 2023 })).length).toBeGreaterThan(0);
});

test('the way back leaves the site as it was before', async () => {
  await exec(
    readFileSync(join(import.meta.dir, '../../../supabase/rollback/0024_group_events.sql'), 'utf8')
  );
  const dates = await visitor('get_upcoming_performances');
  expect(dates).toEqual([
    {
      id: LIVE,
      title: 'ピュアリーモンスター 2026大晦日スペシャル',
      date: day(1),
      venueName: '会場',
      startTime: '18:00',
      eventernoteUrl: 'https://www.eventernote.com/events/503591'
    }
  ]);
  expect(
    (await database.query(`select to_regclass('public.group_events') as name`)).rows[0].name
  ).toBeNull();
});
