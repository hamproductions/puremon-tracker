create or replace function public.get_performance_automation_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_last_success timestamptz;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can read performance automation status';
  end if;

  select max(started_at) into v_last_success
  from public.performance_automation_runs
  where status in ('completed', 'partial') and last_error = '';

  return jsonb_build_object(
    'running', exists (
      select 1 from public.performance_automation_state
      where key = 'tick_lock'
        and nullif(value->>'owner', '') is not null
        and nullif(value->>'leaseUntil', '')::timestamptz > now()
    ),
    'lastRunAt', (
      select max(started_at) from public.performance_automation_runs where status <> 'running'
    ),
    'lastSuccessAt', v_last_success,
    'failedRuns', (
      select count(*) from public.performance_automation_runs
      where last_error <> '' and started_at > coalesce(v_last_success, '-infinity'::timestamptz)
    ),
    'failingSince', (
      select min(started_at) from public.performance_automation_runs
      where last_error <> '' and started_at > coalesce(v_last_success, '-infinity'::timestamptz)
    ),
    'lastError', coalesce((
      select last_error from public.performance_automation_runs
      where last_error <> '' and started_at > coalesce(v_last_success, '-infinity'::timestamptz)
      order by started_at desc
      limit 1
    ), ''),
    'discoveredOn', (
      select value->>'date' from public.performance_automation_state where key = 'discovery'
    ),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'eventId', external_event_id,
        'performanceId', performance_id,
        'title', event_snapshot->>'title',
        'date', event_snapshot->>'date',
        'dueAt', due_at,
        'retryAt', retry_at,
        'status', status,
        'attempts', attempts,
        'lastError', last_error
      ) order by due_at, external_event_id)
      from public.performance_automation_jobs
      where status <> 'completed' and due_at > now() - interval '30 days'
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.update_performance_automation_job(p_event_id text, p_action text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can update performance automation jobs';
  end if;

  if p_action = 'retry' then
    update public.performance_automation_jobs
    set status = 'pending', attempts = 0, retry_at = null, last_error = '',
        due_at = greatest(due_at, now()), updated_at = now()
    where external_event_id = p_event_id and status <> 'completed';
  elsif p_action = 'dismiss' then
    update public.performance_automation_jobs
    set status = 'cancelled', retry_at = null, last_error = 'dismissed', updated_at = now()
    where external_event_id = p_event_id and status in ('pending', 'review_needed');
  else
    raise exception 'unsupported automation job action';
  end if;

  if not found then
    raise exception 'automation job was not found or is already completed';
  end if;
end;
$$;

revoke all on function public.get_performance_automation_status() from public, anon;
revoke all on function public.update_performance_automation_job(text, text) from public, anon;
grant execute on function public.get_performance_automation_status() to authenticated;
grant execute on function public.update_performance_automation_job(text, text) to authenticated;
