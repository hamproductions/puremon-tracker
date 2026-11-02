create table public.performance_automation_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(value) = 'object')
);

create table public.performance_automation_jobs (
  external_event_id text primary key,
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'review_needed', 'completed', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  retry_at timestamptz,
  last_error text not null default '',
  performance_id uuid references public.performances (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index performance_automation_jobs_due_idx
  on public.performance_automation_jobs (due_at, retry_at)
  where status = 'pending';

create table public.performance_automation_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'completed', 'partial', 'failed')),
  result jsonb not null default '{}'::jsonb check (jsonb_typeof(result) = 'object'),
  last_error text not null default ''
);

create table public.performance_automation_budget (
  id boolean primary key default true check (id),
  max_credits integer not null default 90000 check (max_credits = 90000),
  settled_credits integer not null default 3771 check (settled_credits >= 0),
  reserved_credits integer not null default 0 check (reserved_credits >= 0),
  updated_at timestamptz not null default now()
);

insert into public.performance_automation_budget (id) values (true)
on conflict (id) do nothing;

create table public.performance_automation_budget_ledger (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  endpoint text not null,
  query_hash text not null,
  reserved_credits integer not null check (reserved_credits >= 0),
  actual_credits integer check (actual_credits is null or actual_credits >= 0),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'unknown')),
  response jsonb,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (provider, endpoint, query_hash)
);

insert into public.performance_automation_budget_ledger (
  provider, endpoint, query_hash, reserved_credits, actual_credits, status, settled_at
) values (
  'twitterapi', 'historical', 'seeded-exposure-3771-credits-2026-11-02', 0, 3771, 'succeeded', now()
) on conflict (provider, endpoint, query_hash) do nothing;

create or replace function public.performance_automation_acquire_tick_lock(p_owner text, p_lease_seconds integer default 120)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_value jsonb;
begin
  if coalesce(btrim(p_owner), '') = '' or p_lease_seconds < 1 or p_lease_seconds > 3600 then
    raise exception 'owner and a lease from 1 to 3600 seconds are required';
  end if;

  insert into public.performance_automation_state (key, value)
  values ('tick_lock', '{}'::jsonb)
  on conflict (key) do nothing;

  select value into current_value
  from public.performance_automation_state
  where key = 'tick_lock'
  for update;

  if nullif(current_value->>'owner', '') is not null
    and nullif(current_value->>'leaseUntil', '')::timestamptz > now()
    and current_value->>'owner' <> p_owner then
    return false;
  end if;

  update public.performance_automation_state
  set value = jsonb_build_object(
        'owner', p_owner,
        'leaseUntil', now() + make_interval(secs => p_lease_seconds)
      ),
      updated_at = now()
  where key = 'tick_lock';

  return true;
end;
$$;

create or replace function public.performance_automation_release_tick_lock(p_owner text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.performance_automation_state
  set value = '{}'::jsonb, updated_at = now()
  where key = 'tick_lock' and value->>'owner' = p_owner;
  return found;
end;
$$;

create or replace function public.performance_automation_reserve_budget(
  p_provider text,
  p_endpoint text,
  p_query_hash text,
  p_reserved_credits integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  budget public.performance_automation_budget%rowtype;
  reservation_id uuid;
begin
  if coalesce(btrim(p_provider), '') = '' or coalesce(btrim(p_endpoint), '') = ''
    or coalesce(btrim(p_query_hash), '') = '' or p_reserved_credits < 0 then
    raise exception 'provider, endpoint, query hash and non-negative credits are required';
  end if;

  select * into strict budget
  from public.performance_automation_budget
  where id = true
  for update;

  if budget.settled_credits + budget.reserved_credits + p_reserved_credits > budget.max_credits then
    raise exception 'provider credit budget exhausted';
  end if;

  insert into public.performance_automation_budget_ledger (
    provider, endpoint, query_hash, reserved_credits
  ) values (
    p_provider, p_endpoint, p_query_hash, p_reserved_credits
  ) returning id into reservation_id;

  update public.performance_automation_budget
  set reserved_credits = reserved_credits + p_reserved_credits,
      updated_at = now()
  where id = true;

  return reservation_id;
end;
$$;

create or replace function public.performance_automation_settle_budget(
  p_reservation_id uuid,
  p_actual_credits integer,
  p_status text,
  p_response jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  reservation public.performance_automation_budget_ledger%rowtype;
begin
  if p_actual_credits < 0 or p_status not in ('succeeded', 'failed', 'unknown') then
    raise exception 'non-negative actual credits and a supported request status are required';
  end if;

  select * into strict reservation
  from public.performance_automation_budget_ledger
  where id = p_reservation_id
  for update;

  if reservation.status <> 'pending' then
    raise exception 'budget reservation is already settled';
  end if;

  if p_actual_credits > reservation.reserved_credits then
    raise exception 'actual credits exceed reserved request maximum';
  end if;

  perform 1 from public.performance_automation_budget where id = true for update;

  update public.performance_automation_budget_ledger
  set actual_credits = p_actual_credits,
      status = p_status,
      response = p_response,
      settled_at = now()
  where id = p_reservation_id;

  update public.performance_automation_budget
  set reserved_credits = reserved_credits - reservation.reserved_credits,
      settled_credits = settled_credits + p_actual_credits,
      updated_at = now()
  where id = true;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'performance_automation_state',
    'performance_automation_jobs',
    'performance_automation_runs',
    'performance_automation_budget',
    'performance_automation_budget_ledger'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
  end loop;
end;
$$;

revoke all on function public.performance_automation_acquire_tick_lock(text, integer) from public, anon, authenticated;
revoke all on function public.performance_automation_release_tick_lock(text) from public, anon, authenticated;
revoke all on function public.performance_automation_reserve_budget(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.performance_automation_settle_budget(uuid, integer, text, jsonb) from public, anon, authenticated;

grant execute on function public.performance_automation_acquire_tick_lock(text, integer) to service_role;
grant execute on function public.performance_automation_release_tick_lock(text) to service_role;
grant execute on function public.performance_automation_reserve_budget(text, text, text, integer) to service_role;
grant execute on function public.performance_automation_settle_budget(uuid, integer, text, jsonb) to service_role;
