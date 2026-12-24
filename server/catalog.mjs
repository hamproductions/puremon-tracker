import { createDatabase } from './db.mjs';

const CATALOG_IF_CHANGED = `
  with catalog as materialized (select public.get_performance_catalog()::text as value)
  select md5(value) as version, case when md5(value) is distinct from $1 then value end as value
  from catalog`;

let latest = { version: null, value: null };

export async function loadPerformanceCatalog(database = createDatabase()) {
  const { rows } = await database.asVisitor((db) => db.query(CATALOG_IF_CHANGED, [latest.version]));
  if (rows[0].value !== null) latest = rows[0];
  return JSON.parse(latest.value);
}
