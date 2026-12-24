-- Removes the Supabase compatibility objects once every migration has run on the new database.
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop function if exists public.import_supabase_users();
drop table if exists auth.identities;
drop table if exists auth.users;
drop schema if exists storage cascade;
alter default privileges in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public
  revoke all on functions from anon, authenticated, service_role;
