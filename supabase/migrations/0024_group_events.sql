begin;

create table public.group_events (
  id uuid primary key,
  eventernote_id text unique check (eventernote_id ~ '^[0-9]+$'),
  official_id text check (official_id ~ '^[0-9]+$'),
  title text not null check (btrim(title) <> ''),
  date date not null,
  end_date date check (end_date > date),
  venue text not null default '',
  doors_time text check (doors_time ~ '^[0-9]{1,2}:[0-9]{2}$'),
  start_time text check (start_time ~ '^[0-9]{1,2}:[0-9]{2}$'),
  end_time text check (end_time ~ '^[0-9]{1,2}:[0-9]{2}$'),
  kind text not null check (kind in (
    'live', 'release', 'cheki', 'photo', 'sign', 'meet', 'talk', 'recording', 'media', 'stage',
    'reading', 'screening', 'stream', 'sports', 'cafe', 'birthday', 'event'
  )),
  basis text not null default '',
  listed jsonb not null default '{}'::jsonb check (jsonb_typeof(listed) = 'object'),
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'postponed', 'removed')),
  performers jsonb not null default '[]'::jsonb check (jsonb_typeof(performers) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (eventernote_id is not null or official_id is not null)
);

create unique index group_events_official_only_idx on public.group_events (official_id)
  where eventernote_id is null;
create index group_events_date_idx on public.group_events (date);

alter table public.group_events enable row level security;
revoke all on public.group_events from anon, authenticated;
grant all on public.group_events to service_role;

-- The events that the setlist catalog does not show. Past ones that did not take place are left out.
create function public.group_events_without_setlist()
returns setof public.group_events
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with published as materialized (
    select p.id, r.event_snapshot->>'eventernoteUrl' as url
    from public.performances p
    join public.performance_revisions r on r.id = p.current_revision_id
    where r.status = 'published'
  )
  select e.*
  from public.group_events e
  where e.status <> 'removed'
    and (e.status = 'scheduled' or e.date >= (now() at time zone 'Asia/Tokyo')::date)
    and not exists (select 1 from published where published.id = e.id)
    and not exists (
      select 1 from published where published.url = 'https://www.eventernote.com/events/' || e.eventernote_id
    )
$$;

-- One row of the list: ID, date, kind, start, title, venue, then status and last day if they matter.
create function public.group_event_row(e public.group_events)
returns jsonb
language sql
stable
as $$
  select jsonb_build_array(
    e.id, e.date, e.kind, coalesce(e.start_time, ''), e.title, e.venue
  ) || case
    when e.status = 'scheduled' and e.end_date is null then '[]'::jsonb
    else jsonb_build_array(e.status, e.end_date)
  end
$$;

-- All events of a year, or of every year.
create function public.get_group_events(p_year integer default null)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    jsonb_agg(public.group_event_row(e) order by e.date desc, lpad(e.start_time, 5, '0') desc nulls last, e.id),
    '[]'::jsonb
  )
  from public.group_events_without_setlist() e
  where p_year is null or extract(year from e.date) = p_year
$$;

-- What the list brings at once: the present year, until March also the last one, and of the older years the few events
-- that are neither lives nor broadcasts. The others are counted, and come with get_group_events when a year is opened.
create function public.get_recent_group_events()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with start as (
    select extract(year from (now() at time zone 'Asia/Tokyo')::date - interval '3 months')::integer as year
  ), events as materialized (
    select e as item, e.*, extract(year from e.date)::integer as year,
      extract(year from e.date) >= (select year from start) or e.kind not in ('live', 'media') as is_sent
    from public.group_events_without_setlist() e
  )
  select jsonb_build_object(
    'fromYear', (select year from start),
    'events', coalesce((
      select jsonb_agg(public.group_event_row(item) order by date desc, lpad(start_time, 5, '0') desc nulls last, id)
      from events where is_sent
    ), '[]'::jsonb),
    'olderYears', coalesce((
      select jsonb_agg(jsonb_build_object('year', year, 'lives', lives, 'media', media, 'months', months) order by year desc)
      from (
        select year,
          count(*) filter (where kind = 'live') as lives,
          count(*) filter (where kind = 'media') as media,
          jsonb_agg(distinct extract(month from date)::integer) as months
        from events
        where year < (select year from start)
        group by year
      ) years
    ), '[]'::jsonb)
  )
$$;

-- One event for its own page, with the card collections that came out on that day.
create function public.get_group_event(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', e.id,
    'eventernoteId', e.eventernote_id,
    'officialId', e.official_id,
    'title', e.title,
    'date', e.date,
    'endDate', e.end_date,
    'venueName', e.venue,
    'doorsTime', e.doors_time,
    'startTime', e.start_time,
    'endTime', e.end_time,
    'kind', e.kind,
    'status', e.status,
    'performers', e.performers,
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.title, c.id)
      from public.collections c
      where c.release_date = to_char(e.date, 'YYYY-MM-DD')
    ), '[]'::jsonb)
  ))
  from public.group_events e
  where e.id = p_id and e.status <> 'removed'
$$;

-- Coming and recent dates. Lives with a waiting setlist keep the rules of 0022; every other event is added to them.
create or replace function public.get_upcoming_performances()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with waiting as materialized (
    select
      p.id,
      j.external_event_id,
      j.event_snapshot->>'title' as title,
      j.event_snapshot->>'date' as date,
      coalesce(j.event_snapshot->>'venue', '') as venue,
      nullif(j.event_snapshot->>'startTime', '') as start_time,
      j.event_snapshot->>'detailUrl' as eventernote_url
    from public.performance_automation_jobs j
    join public.performances p on p.id = j.performance_id
    where j.status in ('pending', 'review_needed')
      and p.current_revision_id is null
      and coalesce(j.event_snapshot->>'title', '') <> ''
      and j.event_snapshot->>'date' >= to_char((now() at time zone 'Asia/Tokyo')::date - 60, 'YYYY-MM-DD')
      and not exists (
        select 1 from public.performance_revisions r
        where r.performance_id = p.id and r.status = 'unpublished'
      )
      and coalesce((
        select r.event_snapshot->>'status' from public.performance_revisions r
        where r.performance_id = p.id
        order by r.revision_number desc
        limit 1
      ), 'scheduled') not in ('cancelled', 'postponed')
  ), hidden as materialized (
    -- Lives that somebody took back, called off or dismissed in the admin stay away.
    select j.external_event_id
    from public.performance_automation_jobs j
    left join public.performances p on p.id = j.performance_id
    where j.last_error = 'dismissed'
      or exists (
        select 1 from public.performance_revisions r
        where r.performance_id = p.id and r.status = 'unpublished'
      )
      or (j.status in ('pending', 'review_needed') and coalesce((
        select r.event_snapshot->>'status' from public.performance_revisions r
        where r.performance_id = p.id
        order by r.revision_number desc
        limit 1
      ), 'scheduled') in ('cancelled', 'postponed'))
  ), rows as (
    select w.id, w.title, w.date, w.venue, w.start_time, w.eventernote_url,
      coalesce(e.kind, 'live') as kind,
      case when e.status in ('cancelled', 'postponed') then e.status else 'scheduled' end as status,
      null::date as end_date,
      true as waiting, coalesce(e.id = w.id, false) as page
    from waiting w
    left join public.group_events e on e.eventernote_id = w.external_event_id
    union all
    select e.id, e.title, to_char(e.date, 'YYYY-MM-DD'), e.venue, e.start_time,
      'https://www.eventernote.com/events/' || e.eventernote_id,
      e.kind, e.status, e.end_date, false, true
    from public.group_events_without_setlist() e
    where coalesce(e.end_date, e.date) >= (now() at time zone 'Asia/Tokyo')::date - 60
      and not exists (select 1 from waiting w where w.external_event_id = e.eventernote_id)
      and not exists (select 1 from hidden h where h.external_event_id = e.eventernote_id)
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'kind', kind, 'status', nullif(status, 'scheduled'), 'endDate', end_date, 'waiting', waiting, 'page', page
  )) || jsonb_build_object(
    'id', id,
    'title', title,
    'date', date,
    'venueName', venue,
    'startTime', start_time,
    'eventernoteUrl', eventernote_url
  ) order by date, lpad(start_time, 5, '0') nulls last, id), '[]'::jsonb)
  from rows
$$;

revoke all on function public.group_events_without_setlist() from public, anon, authenticated;
revoke all on function public.group_event_row(public.group_events) from public, anon, authenticated;
revoke all on function public.get_group_events(integer) from public;
revoke all on function public.get_recent_group_events() from public;
revoke all on function public.get_group_event(uuid) from public;
revoke all on function public.get_upcoming_performances() from public;

grant execute on function public.get_group_events(integer) to anon, authenticated;
grant execute on function public.get_recent_group_events() to anon, authenticated;
grant execute on function public.get_group_event(uuid) to anon, authenticated;
grant execute on function public.get_upcoming_performances() to anon, authenticated;

commit;
