-- Takes 0026_group_events_start_2025.sql back: the site shows the events since 2024 again. Clear the cache tags afterwards.
begin;

create or replace function public.group_events_start()
returns date
language sql
immutable
as $$
  select date '2024-01-01'
$$;

commit;
