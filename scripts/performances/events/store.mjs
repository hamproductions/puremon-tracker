const COLUMNS = {
  id: 'id',
  eventernoteId: 'eventernote_id',
  officialId: 'official_id',
  title: 'title',
  date: 'date',
  endDate: 'end_date',
  venue: 'venue',
  doorsTime: 'doors_time',
  startTime: 'start_time',
  endTime: 'end_time',
  kind: 'kind',
  basis: 'basis',
  status: 'status',
  performers: 'performers',
  listed: 'listed'
};

export const NOT_A_LIVE = 'not a live';

export const toRecord = (row) =>
  Object.fromEntries(Object.entries(COLUMNS).map(([key, column]) => [column, row[key] ?? null]));

const stable = (value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, value[key]])
      )
    : value;
const isSame = (stored, record) =>
  Object.keys(record).every(
    (column) =>
      JSON.stringify(stable(stored[column] ?? null)) === JSON.stringify(stable(record[column]))
  );

/** Finds the stored event that a row is about, also when only the other source knew it so far. */
export function findStored(stored, { eventernoteId, officialId }) {
  return (
    stored.find((item) => eventernoteId && item.eventernote_id === eventernoteId) ??
    stored.find((item) => officialId && !item.eventernote_id && item.official_id === officialId) ??
    (eventernoteId
      ? undefined
      : stored.find((item) => officialId && item.official_id === officialId))
  );
}

/**
 * What saving these rows would change. An event keeps the ID it was first seen with, because visitors' marks hang on
 * it. If its live already has a draft or a setlist, it takes the ID of that. With `keepNewer`, an event that a source
 * has changed since the rows were made stays as it is stored.
 */
export function planEvents(stored, rows, { performanceIds = new Map(), keepNewer = false } = {}) {
  const plan = { insert: [], update: [], same: 0, kept: 0 };
  const free = new Set(stored);
  for (const row of rows) {
    const known = findStored([...free], row);
    const record = toRecord({
      ...row,
      id: known?.id ?? performanceIds.get(row.eventernoteId) ?? row.id
    });
    free.delete(known);
    if (!known) plan.insert.push(record);
    else if (isSame(known, record)) plan.same += 1;
    else if (keepNewer && !isSame(known, { listed: record.listed })) plan.kept += 1;
    else plan.update.push(record);
  }
  return plan;
}

/** The drafts and setlists that already exist, by Eventernote number. */
export async function loadPerformanceIds(database) {
  const rows = await database.json(
    `select distinct on (event) event, id from (
       select substring(r.event_snapshot->>'eventernoteUrl' from '/events/([0-9]+)$') as event, p.id, 0 as rank
       from public.performances p join public.performance_revisions r on r.id = p.current_revision_id
       where r.status = 'published'
       union all
       select external_event_id, performance_id, 1
       from public.performance_automation_jobs where performance_id is not null
     ) known where event is not null order by event, rank, id`
  );
  return new Map(rows.map(({ event, id }) => [event, id]));
}

export async function saveEvents(database, records, now = new Date()) {
  const updated_at = now.toISOString();
  const size = 200;
  for (let index = 0; index < records.length; index += size)
    await database.insert(
      'group_events',
      records.slice(index, index + size).map((record) => ({ ...record, updated_at })),
      { conflict: ['id'] }
    );
}

/** An event that is certainly no live needs no search for a setlist. */
export async function dropSetlistJobs(database, eventernoteIds) {
  if (!eventernoteIds.length) return 0;
  const { rows } = await database.query(
    `update public.performance_automation_jobs
     set status = 'cancelled', retry_at = null, last_error = $2, updated_at = now()
     where external_event_id = any($1::text[]) and status in ('pending', 'review_needed')
     returning external_event_id`,
    [eventernoteIds, NOT_A_LIVE]
  );
  return rows.length;
}
