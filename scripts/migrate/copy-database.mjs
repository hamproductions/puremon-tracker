import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { from as copyFrom, to as copyTo } from 'pg-copy-streams';
import { describeDatabase } from '../../server/db.mjs';
import { args, root } from '../performances/state.mjs';

const options = args();
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const quote = (name) => pg.escapeIdentifier(name);

const STRUCTURE = `
  with owned as (select oid from pg_namespace where nspname = 'public')
  select 'column ' || c.relname || '.' || a.attname as name,
    concat_ws(' ', format_type(a.atttypid, a.atttypmod), case when a.attnotnull then 'not null' end,
      pg_get_expr(d.adbin, d.adrelid)) as definition
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
  where c.relkind = 'r' and c.relnamespace in (select oid from owned)
  union all
  select 'constraint ' || conrelid::regclass || '.' || conname, pg_get_constraintdef(oid)
  from pg_constraint where connamespace in (select oid from owned) and contype <> 'n'
  union all
  select 'index ' || indexname, indexdef from pg_indexes where schemaname = 'public'
  union all
  select 'function ' || p.oid::regprocedure, md5(pg_get_functiondef(p.oid))
  from pg_proc p where p.pronamespace in (select oid from owned) and p.prokind = 'f'
    and not exists (select 1 from pg_depend where objid = p.oid and deptype = 'e')
  union all
  select 'policy ' || tablename || '.' || policyname,
    concat_ws(' ', cmd, roles::text, qual, with_check) from pg_policies where schemaname = 'public'
  union all
  select 'trigger ' || tgrelid::regclass || '.' || tgname, pg_get_triggerdef(t.oid)
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where not tgisinternal and c.relnamespace in (select oid from owned)
  union all
  select 'row security ' || relname, relrowsecurity::text from pg_class
  where relkind = 'r' and relnamespace in (select oid from owned)
  order by 1`;

const TABLES = `
  select c.relname as name, array_agg(a.attname::text order by a.attname) as columns
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0
    and not a.attisdropped and a.attgenerated = ''
  where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace group by 1 order by 1`;

async function connect(name) {
  const connectionString = process.env[name];
  if (!connectionString) throw new Error(`${name} is required`);
  const { name: label, live, encrypted } = describeDatabase(connectionString);
  if (live && !encrypted) throw new Error(`${name} requires sslmode in the connection string`);
  const client = new pg.Client({ connectionString });
  client.on('error', (error) => console.error(`${name} connection lost: ${error.message}`));
  await client.connect();
  await client.query(`set timezone = 'UTC'`);
  return { client, label };
}

const rows = async (client, sql) => (await client.query(sql)).rows;

async function structureDrift(source, target) {
  const [before, after] = await Promise.all(
    [source, target].map(async (client) => {
      const items = await rows(client, STRUCTURE);
      return new Map(items.map(({ name, definition }) => [name, definition]));
    })
  );
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((name) => before.get(name) !== after.get(name))
    .map((name) =>
      !after.has(name)
        ? `only in source: ${name}`
        : !before.has(name)
          ? `only in target: ${name}`
          : `differs: ${name}`
    );
}

async function unfinishedWork(source) {
  const [{ images }] = await rows(
    source,
    `select count(*)::int as images from (
       select image_url from public.bromide_images
       union all select image_url from public.submissions where status = 'pending'
     ) used where image_url like 'https://%/storage/v1/object/public/bromides/%'`
  );
  const [{ present }] = await rows(
    source,
    `select to_regclass('auth.identities') is not null as present`
  );
  const [{ logins }] = present
    ? await rows(
        source,
        `select count(distinct provider_id)::int as logins from auth.identities i
         where provider in ('x', 'twitter') and not exists (
           select 1 from public.auth_accounts a
           where a.provider_id = 'twitter' and a.account_id = i.provider_id
         )`
      )
    : [{ logins: 0 }];
  return [
    images && `${images} images are still in Supabase Storage: run copy-images.mjs --apply`,
    logins && `${logins} X logins are not imported: run select public.import_supabase_users()`
  ].filter(Boolean);
}

async function fingerprint(client, { name, columns }) {
  const row = `row(${columns.map(quote).join(', ')})::text`;
  const [result] = await rows(
    client,
    `select count(*)::int as count, md5(string_agg(hash, '' order by hash)) as hash
     from (select md5(${row}) as hash from public.${quote(name)}) hashed`
  );
  return result;
}

async function copyRows(source, target, tables) {
  const foreignKeys = await rows(
    target,
    `select conrelid::regclass::text as name, conname, pg_get_constraintdef(oid) as definition
     from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`
  );
  for (const key of foreignKeys)
    await target.query(`alter table ${key.name} drop constraint ${quote(key.conname)}`);
  for (const { name } of tables)
    await target.query(`alter table public.${quote(name)} disable trigger user`);
  await target.query(`truncate ${tables.map(({ name }) => `public.${quote(name)}`).join(', ')}`);
  for (const { name, columns } of tables) {
    const list = `public.${quote(name)} (${columns.map(quote).join(', ')})`;
    await pipeline(
      source.query(copyTo(`copy ${list} to stdout`)),
      target.query(copyFrom(`copy ${list} from stdin`))
    );
  }
  for (const { name } of tables)
    await target.query(`alter table public.${quote(name)} enable trigger user`);
  for (const key of foreignKeys)
    await target.query(
      `alter table ${key.name} add constraint ${quote(key.conname)} ${key.definition}`
    );
}

async function compare(source, target, tables) {
  const result = { tables: tables.length, rows: 0, mismatched: [] };
  for (const table of tables) {
    const [before, after] = await Promise.all([
      fingerprint(source, table),
      fingerprint(target, table)
    ]);
    result.rows += after.count;
    if (before.count !== after.count || before.hash !== after.hash)
      result.mismatched.push(`${table.name}: ${before.count} -> ${after.count}`);
  }
  return result;
}

const source = await connect('SOURCE_DATABASE_URL');
const target = await connect('TARGET_DATABASE_URL');
try {
  if (options.target !== target.label)
    throw new Error(`--target must name the target exactly: ${target.label}`);
  if (source.label === target.label) throw new Error('Source and target must differ');
  await source.client.query('begin isolation level repeatable read read only');
  const tables = await rows(source.client, TABLES);
  if (options.check === true) {
    const result = await compare(source.client, target.client, tables);
    console.log(JSON.stringify({ mode: 'check', ...result }, null, 2));
    if (result.mismatched.length) process.exitCode = 1;
  } else {
    const unfinished = await unfinishedWork(source.client);
    if (unfinished.length) throw new Error(unfinished.join('\n'));
    if ((await rows(target.client, TABLES)).length)
      throw new Error('The target database must be empty');
    await target.client.query(read('db/bootstrap.sql'));
    for (const file of readdirSync(path.join(root, 'supabase/migrations')).sort())
      await target.client.query(read(`supabase/migrations/${file}`));
    const drift = await structureDrift(source.client, target.client);
    if (drift.length && options['accept-drift'] !== true)
      throw new Error(`Source structure differs from the migrations:\n${drift.join('\n')}`);
    await target.client.query('begin');
    await copyRows(source.client, target.client, tables);
    const result = await compare(source.client, target.client, tables);
    if (result.mismatched.length)
      throw new Error(`Copied rows differ:\n${result.mismatched.join('\n')}`);
    await target.client.query('commit');
    await target.client.query(read('db/finalize.sql'));
    await target.client.query('analyze');
    console.log(JSON.stringify({ mode: 'copied', ...result, drift }, null, 2));
  }
} catch (error) {
  await target.client.query('rollback').catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await Promise.all([source.client.end(), target.client.end()]);
}
