import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { parseDetail, parseEvents } from '../discover.mjs';
import { args, root } from '../state.mjs';
import { seriesName } from './kind.mjs';
import { matchOfficial } from './match.mjs';
import { OFFICIAL_SCHEDULE, officialUrl, parseAnnouncement, parseSchedule } from './official.mjs';
import { eventRow, isDuplicate, reviewedOfficialId } from './rows.mjs';

/**
 * Reads every event that Eventernote and the official archive show and writes data/performances/group-events.json.
 * Pages are kept in the folder given with --cache, so a second run asks the sites for nothing.
 */
const options = args();
if (typeof options.cache !== 'string') throw new Error('--cache <folder> is required.');
const cache = path.resolve(options.cache);
const LISTING =
  'https://www.eventernote.com/actors/%E3%83%94%E3%83%A5%E3%82%A2%E3%83%AA%E3%83%BC%E3%83%A2%E3%83%B3%E3%82%B9%E3%82%BF%E3%83%BC/27945/events?actor_id=27945&limit=20&page=';
const WEEKLY_TV = /MIRAI系アイドルTV/u;

async function page(name, url, isValid) {
  const file = path.join(cache, name);
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetch(url, {
    headers: { 'user-agent': 'PuremonPerformanceArchive/1.0' },
    signal: AbortSignal.timeout(20000)
  });
  const html = await response.text();
  if (!response.ok || !isValid(html)) throw new Error(`${url} returned HTTP ${response.status}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
  await wait(800);
  return html;
}

async function listing() {
  const events = new Map();
  for (let number = 1; ; number++) {
    const html = await page(
      `raw/en-${String(number).padStart(3, '0')}.html`,
      `${LISTING}${number}`,
      (text) => text.includes('ピュアリーモンスターのイベント')
    );
    for (const event of parseEvents(html, number)) events.set(event.id, event);
    if (!html.includes(`page=${number + 1}`)) return events;
  }
}

async function archive(lastYear) {
  const entries = new Map();
  for (let year = 2017; year <= lastYear; year++)
    for (let month = 1; month <= (year === lastYear ? 6 : 12); month++) {
      const html = await page(
        `raw/su-${year}-${String(month).padStart(2, '0')}.html`,
        `${OFFICIAL_SCHEDULE.slice(0, -1)}-archive?search_year=${year}&search_month=${month}`,
        (text) => text.includes('Event Archive')
      );
      for (const entry of parseSchedule(html)) entries.set(`${entry.id}:${entry.date}`, entry);
    }
  return entries;
}

const events = await listing();
const entries = await archive(new Date().getUTCFullYear() + 1);
const details = new Map();
for (const event of events.values())
  details.set(
    event.id,
    parseDetail(
      await page(`en/${event.id}.html`, event.detailUrl, (text) =>
        text.includes('gb_events_detail_title')
      ),
      event
    )
  );
const announcements = new Map();
for (const { id, title } of entries.values())
  if (!announcements.has(id) && !WEEKLY_TV.test(title.normalize('NFKC')))
    announcements.set(
      id,
      parseAnnouncement(
        await page(`su/${id}.html`, officialUrl(id), (text) => text.includes('<article'))
      )
    );

const catalog = JSON.parse(await readFile(path.join(cache, 'live-catalog.json'), 'utf8'));
const liveSeries = new Set(catalog.events.map((event) => seriesName(event.title)).filter(Boolean));
const official = [...entries.values()].filter((entry) => !isDuplicate.official(entry.id));
const listed = [...events.values()].filter((event) => !isDuplicate.eventernote(event.id));
const matches = matchOfficial(listed, official, ({ id }) =>
  details
    .get(id)
    .relatedLinks.flatMap(
      (url) => url.match(/stand-up-project\.jp\/(?:schedule\/|\?p=)(\d+)/)?.[1] ?? []
    )
);
for (const event of listed) {
  const id = reviewedOfficialId(event.id);
  const entry = id && official.find((item) => item.id === id);
  if (entry) matches.set(event.id, { entry, score: 1, reviewed: true });
}
const matched = new Set([...matches.values()].map(({ entry }) => entry));
const rows = [
  ...listed.map((event) => {
    const entry = matches.get(event.id)?.entry;
    return eventRow({
      event,
      detail: details.get(event.id),
      official: entry,
      announcement: announcements.get(entry?.id),
      liveSeries
    });
  }),
  ...official
    .filter((entry) => !matched.has(entry))
    .map((entry) =>
      eventRow({ official: entry, announcement: announcements.get(entry.id), liveSeries })
    )
].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
if (new Set(rows.map(({ id }) => id)).size !== rows.length)
  throw new Error('Two events share an ID');

const file = path.join(root, 'data/performances/group-events.json');
await writeFile(file, `[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`);
const count = (key) =>
  Object.fromEntries(
    Object.entries(Object.groupBy(rows, key)).map(([name, list]) => [name, list.length])
  );
console.log(
  JSON.stringify(
    {
      eventernote: events.size,
      official: entries.size,
      both: matches.size,
      eventernoteOnly: rows.filter((row) => !row.officialId).length,
      officialOnly: rows.filter((row) => !row.eventernoteId).length,
      events: rows.length,
      kinds: count((row) => row.kind),
      status: count((row) => row.status)
    },
    null,
    2
  )
);
