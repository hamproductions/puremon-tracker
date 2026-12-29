import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { openDatabase } from '../database.mjs';
import { args, root } from '../state.mjs';
import { isNeverLive } from './kinds.mjs';
import { dropSetlistJobs, loadPerformanceIds, planEvents, saveEvents } from './store.mjs';

/**
 * Saves the collected events. Without `apply` it only says what it would do. A second run changes nothing, and what the
 * daily search has updated since stays.
 */
export async function importEvents(database, rows, { apply = false, now = new Date() } = {}) {
  return database.transaction(async (db) => {
    if (apply) await db.query('lock table public.group_events in share row exclusive mode');
    const stored = await db.json('select * from public.group_events');
    const plan = planEvents(stored, rows, {
      performanceIds: await loadPerformanceIds(db),
      keepNewer: true
    });
    const neverLive = rows
      .filter(({ eventernoteId, kind }) => eventernoteId && isNeverLive(kind))
      .map(({ eventernoteId }) => eventernoteId);
    const published = await db.json(
      `select distinct substring(r.event_snapshot->>'eventernoteUrl' from '/events/([0-9]+)$') as event
       from public.performances p join public.performance_revisions r on r.id = p.current_revision_id
       where r.status = 'published'`
    );
    const online = new Set(published.map(({ event }) => event));
    const withoutJob = neverLive.filter((id) => !online.has(id));
    let jobs;
    if (apply) {
      await saveEvents(db, [...plan.insert, ...plan.update], now);
      jobs = await dropSetlistJobs(db, withoutJob);
    } else
      jobs = (
        await db.json(
          `select external_event_id from public.performance_automation_jobs
           where external_event_id = any($1::text[]) and status in ('pending', 'review_needed')`,
          [withoutJob]
        )
      ).length;
    return { plan, storedBefore: stored.length, jobs };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const options = args();
  const known = new Set(['input', 'apply', 'plan', 'database-url-env', 'live-database']);
  for (const name of Object.keys(options))
    if (!known.has(name)) throw new Error(`Unsupported option: --${name}`);
  const input = path.resolve(root, options.input ?? 'data/performances/group-events.json');
  const rows = JSON.parse(await readFile(input, 'utf8'));
  const { database, target, close } = openDatabase(options);
  try {
    const { plan, storedBefore, jobs } = await importEvents(database, rows, {
      apply: options.apply === true
    });
    if (typeof options.plan === 'string')
      await writeFile(options.plan, `${JSON.stringify(plan, null, 2)}\n`);
    console.log(
      JSON.stringify({
        target,
        applied: options.apply === true,
        rows: rows.length,
        storedBefore,
        insert: plan.insert.length,
        update: plan.update.length,
        same: plan.same,
        keptAsStored: plan.kept,
        setlistSearchesStopped: jobs
      })
    );
  } finally {
    await close();
  }
}
