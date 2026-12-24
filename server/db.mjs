import pg from 'pg';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
let sharedPool;

export function describeDatabase(connectionString) {
  const { user, host, port, database, ssl } = new pg.Client({ connectionString });
  return {
    name: `${user}@${host}:${port}/${database}`,
    live: !LOOPBACK.has(host),
    encrypted: Boolean(ssl)
  };
}

export function createPool(connectionString, options) {
  const { live, encrypted } = describeDatabase(connectionString);
  if (live && !encrypted)
    throw new Error('Remote databases require sslmode in the connection string');
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 10_000, ...options });
  const report = (error) => console.error('Database connection lost', error.message);
  pool.on('error', report);
  pool.on('connect', (client) => client.on('error', report));
  return pool;
}

export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
  sharedPool ??= createPool(process.env.DATABASE_URL, {
    max: 3,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true
  });
  return sharedPool;
}

function identifier(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Invalid database identifier: ${name}`);
  return `"${name}"`;
}

const table = (name) => `public.${identifier(name)}`;
const parameter = (value) =>
  value !== null && typeof value === 'object' && !Buffer.isBuffer(value)
    ? JSON.stringify(value)
    : value;

function connection(query) {
  const json = async (sql, values = []) => {
    const { rows } = await query(
      `select coalesce(jsonb_agg(to_jsonb(item)), '[]'::jsonb) as value from (${sql}) item`,
      values
    );
    return rows[0].value;
  };
  return {
    query,
    json,
    async first(sql, values) {
      return (await json(sql, values))[0] ?? null;
    },
    select(name, columns, field, values) {
      const list = columns.map(identifier).join(', ');
      return json(
        `select ${list} from ${table(name)} where ${identifier(field)}::text = any($1::text[])`,
        [values.map(String)]
      );
    },
    insert(name, rows, { conflict, ignore = false, returning = 'true as saved' } = {}) {
      if (!rows.length) return Promise.resolve([]);
      const columns = Object.keys(rows[0]);
      if (rows.some((row) => Object.keys(row).sort().join() !== [...columns].sort().join()))
        throw new Error(`Rows for ${name} must share the same columns`);
      const list = columns.map(identifier).join(', ');
      const updates = columns
        .filter((column) => !conflict?.includes(column))
        .map((column) => `${identifier(column)} = excluded.${identifier(column)}`)
        .join(', ');
      const action = !conflict
        ? ''
        : `on conflict (${conflict.map(identifier).join(', ')}) do ${
            ignore || !updates ? 'nothing' : `update set ${updates}`
          }`;
      return query(
        `insert into ${table(name)} (${list})
         select ${list} from jsonb_populate_recordset(null::${table(name)}, $1::jsonb)
         ${action} returning ${returning}`,
        [JSON.stringify(rows)]
      ).then((result) => result.rows);
    },
    async update(name, key, values) {
      const keys = Object.keys(key);
      const assignments = Object.keys(values)
        .map((column) => `${identifier(column)} = next.${identifier(column)}`)
        .join(', ');
      const conditions = keys
        .map((column, index) => `target.${identifier(column)}::text = $${index + 2}::text`)
        .join(' and ');
      const { rows } = await query(
        `update ${table(name)} target set ${assignments}
         from jsonb_populate_record(null::${table(name)}, $1::jsonb) next
         where ${conditions} returning true as saved`,
        [JSON.stringify(values), ...keys.map((column) => String(key[column]))]
      );
      return rows.length;
    },
    async rpc(name, args = {}) {
      const names = Object.keys(args);
      const list = names.map((key, index) => `${identifier(key)} => $${index + 1}`).join(', ');
      const { rows } = await query(
        `select ${table(name)}(${list}) as value`,
        names.map((key) => parameter(args[key]))
      );
      return rows[0].value === '' ? null : rows[0].value;
    }
  };
}

export function createDatabase(pool = getPool()) {
  async function transaction(work, claims) {
    const client = await pool.connect();
    let failure;
    try {
      await client.query('begin');
      if (claims)
        await client.query(
          `select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`,
          [claims.role, JSON.stringify(claims)]
        );
      const result = await work(connection((sql, values) => client.query(sql, values)));
      await client.query('commit');
      return result;
    } catch (error) {
      failure = error;
      await client.query('rollback').catch((rollbackError) => {
        failure = rollbackError;
      });
      throw error;
    } finally {
      client.release(failure && !failure.code ? failure : undefined);
    }
  }
  return {
    ...connection((sql, values) => pool.query(sql, values)),
    transaction,
    asVisitor: (work) => transaction(work, { role: 'anon' }),
    asUser: (userId, work) => transaction(work, { role: 'authenticated', sub: userId })
  };
}
