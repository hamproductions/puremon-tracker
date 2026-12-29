import { parseDetail } from '../discover.mjs';
import { seriesName } from './kind.mjs';
import { matchOfficial } from './match.mjs';
import { OFFICIAL_SCHEDULE, officialUrl, parseAnnouncement, parseSchedule } from './official.mjs';
import { eventRow, isDuplicate, listedAs, reviewedOfficialId } from './rows.mjs';
import { findStored, loadPerformanceIds, planEvents, saveEvents } from './store.mjs';

const DAY = 86_400_000;
/** More dates than this do not disappear in one day. Then a page was read wrong, and nothing is taken away. */
const MOST_REMOVED = 5;

const daysBack = (now, days) =>
  new Date(now.getTime() + 9 * 3_600_000 - days * DAY).toISOString().slice(0, 10);

async function readDetail(event, read) {
  const html = await read(event.detailUrl);
  if (!html.includes('gb_events_detail_title')) throw new Error('Event page has changed');
  return parseDetail(html, event);
}

const linkedIds = (detail) =>
  detail.relatedLinks.flatMap(
    (url) => url.match(/stand-up-project\.jp\/(?:schedule\/|\?p=)(\d+)/)?.[1] ?? []
  );

/**
 * Brings the coming events up to date: new ones come in, moved and cancelled ones change, and those that no source
 * lists any more disappear. `discovered` is the Eventernote listing down to a date in the past.
 */
export async function refreshGroupEvents({
  database,
  discovered,
  catalog,
  read,
  now = new Date()
}) {
  const today = daysBack(now, 0);
  const stored = await database.json(
    'select * from public.group_events where date >= $1::date - 60',
    [today]
  );
  const errors = [];
  let official = null;
  try {
    official = parseSchedule(await read(OFFICIAL_SCHEDULE)).filter(
      ({ id }) => !isDuplicate.official(id)
    );
  } catch (error) {
    errors.push(`Official schedule: ${error.message}`);
  }
  const liveSeries = new Set(
    catalog.events.map((event) => seriesName(event.title)).filter(Boolean)
  );
  const listing = discovered.filter(
    ({ id, date }) => date >= daysBack(now, 7) && !isDuplicate.eventernote(id)
  );
  const details = new Map();
  for (const event of listing) {
    const known = findStored(stored, { eventernoteId: event.id });
    if (known?.listed.eventernote === listedAs.eventernote(event)) continue;
    try {
      details.set(event.id, await readDetail(event, read));
    } catch (error) {
      errors.push(`${event.detailUrl}: ${error.message}`);
    }
  }
  const matches = matchOfficial(listing, official ?? [], ({ id }) => [
    ...[reviewedOfficialId(id), findStored(stored, { eventernoteId: id })?.official_id].filter(
      Boolean
    ),
    ...(details.has(id) ? linkedIds(details.get(id)) : [])
  ]);
  const rows = [];
  const add = async (event, entry) => {
    const known = findStored(stored, { eventernoteId: event?.id, officialId: entry?.id });
    const isKnown =
      known &&
      (!event || known.listed.eventernote === listedAs.eventernote(event)) &&
      (!entry || known.listed.official === listedAs.official(entry));
    if (isKnown && known.status !== 'removed') return;
    try {
      const detail = event ? (details.get(event.id) ?? (await readDetail(event, read))) : undefined;
      // The schedule shows coming entries only, so an event keeps what is known from an earlier one.
      const officialId = entry?.id ?? known?.official_id;
      const announcement = officialId ? parseAnnouncement(await read(officialUrl(officialId))) : '';
      const row = eventRow({ event, detail, official: entry, announcement, liveSeries });
      rows.push(
        entry || !officialId
          ? row
          : {
              ...row,
              officialId,
              ...(known.basis === 'category' ? { kind: known.kind, basis: known.basis } : {}),
              listed: { ...row.listed, official: known.listed.official }
            }
      );
    } catch (error) {
      errors.push(`${event?.detailUrl ?? officialUrl(entry.id)}: ${error.message}`);
    }
  };
  for (const event of listing) await add(event, matches.get(event.id)?.entry);
  const matched = new Set([...matches.values()].map(({ entry }) => entry));
  for (const entry of official ?? []) {
    const known = findStored(stored, { officialId: entry.id });
    if (matched.has(entry) || known?.eventernote_id) continue;
    await add(undefined, entry);
  }
  const plan = planEvents(stored, rows, { performanceIds: await loadPerformanceIds(database) });
  const listed = new Set(listing.map(({ id }) => id));
  const announced = new Set((official ?? []).map(({ id }) => id));
  const gone = official
    ? stored.filter(
        (item) =>
          item.date > today &&
          item.status !== 'removed' &&
          !listed.has(item.eventernote_id) &&
          !announced.has(item.official_id) &&
          !plan.update.some(({ id }) => id === item.id)
      )
    : [];
  if (gone.length > MOST_REMOVED)
    errors.push(`${gone.length} coming events are missing in both sources`);
  else
    for (const item of gone)
      await database.update(
        'group_events',
        { id: item.id },
        { status: 'removed', updated_at: now.toISOString() }
      );
  await saveEvents(database, [...plan.insert, ...plan.update], now);
  const events = await database.json(
    `select id, eventernote_id, kind from public.group_events where eventernote_id = any($1::text[])`,
    [listing.map(({ id }) => id)]
  );
  return {
    added: plan.insert.length,
    changed: plan.update.length,
    removed: gone.length > MOST_REMOVED ? 0 : gone.length,
    errors,
    byEventernoteId: new Map(events.map((item) => [item.eventernote_id, item]))
  };
}
