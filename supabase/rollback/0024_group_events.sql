-- Takes 0024_group_events.sql and 0025_group_events_start.sql back: first return the site to a release from before it, then run this file.
-- Marks that visitors made on these events stay in user_preferences; the older release ignores them.
begin;

create or replace function public.get_upcoming_performances()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'title', j.event_snapshot->>'title',
    'date', j.event_snapshot->>'date',
    'venueName', coalesce(j.event_snapshot->>'venue', ''),
    'startTime', nullif(j.event_snapshot->>'startTime', ''),
    'eventernoteUrl', j.event_snapshot->>'detailUrl'
  ) order by j.event_snapshot->>'date', nullif(j.event_snapshot->>'startTime', '') nulls last, p.id), '[]'::jsonb)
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
$$;

revoke all on function public.get_upcoming_performances() from public;
grant execute on function public.get_upcoming_performances() to anon, authenticated;

drop function public.get_group_event(uuid);
drop function public.get_recent_group_events();
drop function public.get_group_events(integer);
drop function public.group_event_row(public.group_events);
drop function public.group_events_without_setlist();
drop function if exists public.group_events_start();
drop table public.group_events;

commit;
