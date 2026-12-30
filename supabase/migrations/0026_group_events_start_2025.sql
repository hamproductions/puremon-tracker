begin;

-- The first day that the site shows is the day of its first setlist. Older events stay in the table, unseen.
create or replace function public.group_events_start()
returns date
language sql
immutable
as $$
  select date '2025-10-17'
$$;

commit;
