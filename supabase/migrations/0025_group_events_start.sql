begin;

-- The first day that the site shows. Older events stay in the table and appear nowhere.
create function public.group_events_start()
returns date
language sql
immutable
as $$
  select date '2024-01-01'
$$;

create or replace function public.group_events_without_setlist()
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
    and e.date >= public.group_events_start()
    and (e.status = 'scheduled' or e.date >= (now() at time zone 'Asia/Tokyo')::date)
    and not exists (select 1 from published where published.id = e.id)
    and not exists (
      select 1 from published where published.url = 'https://www.eventernote.com/events/' || e.eventernote_id
    )
$$;

create or replace function public.get_group_event(p_id uuid)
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
  where e.id = p_id and e.status <> 'removed' and e.date >= public.group_events_start()
$$;

revoke all on function public.group_events_start() from public, anon, authenticated;

commit;
