import { createDatabase, createPool, describeDatabase } from '../../server/db.mjs';

export function openDatabase(options) {
  const name = String(options['database-url-env'] ?? 'DATABASE_URL');
  if (!/^[A-Z_][A-Z0-9_]*$/.test(name))
    throw new Error('--database-url-env must be an environment variable name.');
  const connectionString = process.env[name];
  if (!connectionString) throw new Error(`Missing database environment variable ${name}.`);
  const { name: target, live } = describeDatabase(connectionString);
  if (live && options['live-database'] !== target)
    throw new Error(`Remote databases require --live-database ${target}`);
  if (!live && options['live-database'] !== undefined)
    throw new Error('--live-database cannot be used with a loopback database.');
  const pool = createPool(connectionString, { max: 3 });
  return { database: createDatabase(pool), live, target, close: () => pool.end() };
}

export async function automationAdmin(database, email = process.env.PERFORMANCE_AUTOMATION_EMAIL) {
  if (!email) throw new Error('PERFORMANCE_AUTOMATION_EMAIL is required');
  const user = await database.first(
    `select u.id from public.auth_users u join public.profiles p on p.id = u.id
     where u.email = lower($1) and p.is_admin`,
    [email]
  );
  if (!user) throw new Error('The automation admin account was not found');
  return { rpc: (name, args) => database.asUser(user.id, (db) => db.rpc(name, args)) };
}
