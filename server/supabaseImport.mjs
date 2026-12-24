export async function importSupabaseUsers(database) {
  const { rows } = await database.query(
    "select to_regprocedure('public.import_supabase_users()') is not null as available"
  );
  if (rows[0].available) await database.rpc('import_supabase_users');
}
