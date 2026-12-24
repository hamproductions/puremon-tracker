begin;

create table public.auth_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  email_verified boolean not null default false,
  image text,
  handle text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index auth_sessions_user_idx on public.auth_sessions (user_id);

create table public.auth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  provider_id text not null,
  account_id text not null,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, account_id)
);

create index auth_accounts_user_idx on public.auth_accounts (user_id);

create table public.auth_verifications (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index auth_verifications_identifier_idx on public.auth_verifications (identifier);

create table public.bromide_files (
  path text primary key,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea not null check (octet_length(bytes) between 1 and 10485760),
  created_by uuid references public.auth_users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index bromide_files_created_by_idx on public.bromide_files (created_by, created_at);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'auth_users', 'auth_sessions', 'auth_accounts', 'auth_verifications', 'bromide_files'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
  end loop;
end;
$$;

grant delete on public.bromide_files to authenticated;
grant select (path) on public.bromide_files to authenticated;

create policy "admins read bromide file paths"
  on public.bromide_files for select to authenticated
  using (public.is_admin(auth.uid()));

create policy "admins delete bromide files"
  on public.bromide_files for delete to authenticated
  using (public.is_admin(auth.uid()));

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, handle, display_name, avatar_url)
  values (new.id, new.handle, new.name, new.image)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- X identities keep their numeric account ID. When one X account has several
-- Supabase users, the most recently used one receives the login. Safe to repeat.
create or replace function public.import_supabase_users()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_users integer;
  v_accounts integer;
  v_duplicates integer;
  v_claimed integer;
begin
  perform pg_advisory_xact_lock(hashtext('import_supabase_users'));
  create temporary table supabase_x_identities on commit drop as
  select user_id, provider_id, last_used, row_number() over (
    partition by provider_id order by last_used desc nulls last, user_id
  ) as preference
  from (
    select user_id, provider_id, max(last_sign_in_at) as last_used
    from auth.identities
    where provider in ('x', 'twitter')
    group by user_id, provider_id
  ) identities;

  delete from supabase_x_identities i
  using public.auth_accounts a
  where a.provider_id = 'twitter' and a.account_id = i.provider_id and a.user_id <> i.user_id
    and i.preference = 1;
  get diagnostics v_claimed = row_count;

  insert into public.auth_users (id, name, email, image, handle, created_at)
  select
    u.id,
    coalesce(
      u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name',
      u.raw_user_meta_data->>'user_name', 'user'
    ),
    case
      when i.user_id is not null then i.provider_id || '@twitter.placeholder.invalid'
      when exists (
        select 1 from auth.identities x where x.user_id = u.id and x.provider in ('x', 'twitter')
      ) or u.email is null or exists (
        select 1 from public.auth_users taken where taken.email = lower(u.email) and taken.id <> u.id
      ) then u.id || '@user.placeholder.invalid'
      else lower(u.email)
    end,
    coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
    coalesce(u.raw_user_meta_data->>'user_name', u.raw_user_meta_data->>'preferred_username'),
    coalesce(u.created_at, now())
  from auth.users u
  left join lateral (
    select x.user_id, x.provider_id from supabase_x_identities x
    where x.user_id = u.id and x.preference = 1
    order by x.last_used desc nulls last, x.provider_id limit 1
  ) i on true
  on conflict (id) do update set email = excluded.email, updated_at = now()
  where auth_users.email <> excluded.email and auth_users.email like '%@user.placeholder.invalid';

  insert into public.auth_accounts (user_id, provider_id, account_id)
  select user_id, 'twitter', provider_id from supabase_x_identities where preference = 1
  on conflict (provider_id, account_id) do nothing;

  select count(*) into v_users from public.auth_users;
  select count(*) into v_accounts from public.auth_accounts;
  select count(*) into v_duplicates from (
    select provider_id from auth.identities where provider in ('x', 'twitter')
    group by provider_id having count(distinct user_id) > 1
  ) d;
  drop table supabase_x_identities;
  return jsonb_build_object(
    'users', v_users,
    'accounts', v_accounts,
    'duplicateXAccounts', v_duplicates,
    'claimedByOtherUsers', v_claimed
  );
end;
$$;

select public.import_supabase_users();

create trigger on_app_user_created
  after insert on public.auth_users
  for each row execute function public.handle_new_auth_user();

insert into public.profiles (id, handle, display_name, avatar_url)
select id, handle, name, image from public.auth_users
on conflict (id) do nothing;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.auth_users (id, name, email, image, handle)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name',
      new.raw_user_meta_data->>'user_name', 'user'),
    new.id || '@user.placeholder.invalid',
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'),
    coalesce(new.raw_user_meta_data->>'user_name', new.raw_user_meta_data->>'preferred_username')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

do $$
declare
  reference record;
begin
  for reference in
    select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
    from pg_constraint
    where contype = 'f' and confrelid = 'auth.users'::regclass
      and connamespace = 'public'::regnamespace
  loop
    execute format('alter table %s drop constraint %I', reference.table_name, reference.conname);
    execute format('alter table %s add constraint %I %s', reference.table_name, reference.conname,
      replace(reference.definition, 'REFERENCES auth.users(', 'REFERENCES public.auth_users('));
  end loop;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.import_supabase_users() from public, anon, authenticated;

commit;
