begin;

create table public.performance_costumes (
  id uuid primary key,
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

alter table public.performance_revision_entries
  add column costumes jsonb check (costumes is null or jsonb_typeof(costumes) = 'array'),
  add column costume_review jsonb check (costume_review is null or jsonb_typeof(costume_review) = 'object');

create or replace function public.performance_costume_review_valid(p_review jsonb)
returns boolean
language sql
immutable
as $$
  select coalesce(jsonb_typeof(p_review) = 'object'
    and p_review->'reviewed' = 'true'::jsonb
    and jsonb_typeof(p_review->'basis') = 'string'
    and btrim(coalesce(p_review->>'basis', '')) <> '', false)
$$;

create or replace function public.performance_validate_costume_assignments(p_assignments jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  assignment jsonb;
  costume_id uuid;
begin
  if jsonb_typeof(p_assignments) is distinct from 'array' then
    raise exception 'costume assignments must be an array';
  end if;

  if exists (
    select item->>'costumeId'
    from jsonb_array_elements(p_assignments) item
    group by item->>'costumeId'
    having count(*) > 1
  ) then
    raise exception 'duplicate costume assignment';
  end if;

  for assignment in select value from jsonb_array_elements(p_assignments)
  loop
    if jsonb_typeof(assignment) is distinct from 'object'
      or jsonb_typeof(assignment->'costumeId') is distinct from 'string'
      or coalesce(assignment->>'costumeId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or jsonb_typeof(assignment->'memberIds') is distinct from 'array' then
      raise exception 'costume assignment requires a valid costumeId and memberIds array';
    end if;

    costume_id := (assignment->>'costumeId')::uuid;
    if not exists (select 1 from public.performance_costumes where id = costume_id) then
      raise exception 'costume assignment references an unknown costume';
    end if;

    if exists (
      select member.value
      from jsonb_array_elements(assignment->'memberIds') member
      where jsonb_typeof(member.value) is distinct from 'string'
        or not exists (select 1 from public.members where id = member.value #>> '{}')
    ) then
      raise exception 'costume assignment references an unknown member';
    end if;

    if exists (
      select member.value #>> '{}'
      from jsonb_array_elements(assignment->'memberIds') member
      group by member.value #>> '{}'
      having count(*) > 1
    ) then
      raise exception 'duplicate costume assignment member';
    end if;
  end loop;
end;
$$;

create or replace function public.performance_validate_costume_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry jsonb;
  assignments jsonb;
  evidence jsonb;
begin
  if new.performance_snapshot ? 'costumeReview'
    and not public.performance_costume_review_valid(new.performance_snapshot->'costumeReview') then
    raise exception 'performance costume review requires reviewed=true and a nonempty basis';
  end if;

  if new.performance_snapshot ? 'costumes' then
    assignments := new.performance_snapshot->'costumes';
    perform public.performance_validate_costume_assignments(assignments);
    if jsonb_array_length(assignments) > 0 then
      evidence := coalesce(new.performance_snapshot->'evidence', '[]'::jsonb);
      if not (case
        when jsonb_typeof(evidence) = 'array' then exists (
          select 1
          from jsonb_array_elements(evidence) item
          join jsonb_array_elements(new.sources_snapshot) source
            on source->>'id' = item->>'sourceId'
          where item->>'fieldPath' = 'costumes'
        )
        else false
      end) and not public.performance_costume_review_valid(new.performance_snapshot->'costumeReview') then
        raise exception 'performance costume assignments need bundled field evidence';
      end if;
    end if;
  end if;

  if new.performance_snapshot ? 'entries' then
    if jsonb_typeof(new.performance_snapshot->'entries') is distinct from 'array' then
      raise exception 'performance entries must be an array';
    end if;
    for entry in select value from jsonb_array_elements(new.performance_snapshot->'entries')
    loop
      if entry ? 'costumeReview'
        and not public.performance_costume_review_valid(entry->'costumeReview') then
        raise exception 'entry costume review requires reviewed=true and a nonempty basis';
      end if;
      if entry ? 'costumes' then
        assignments := entry->'costumes';
        perform public.performance_validate_costume_assignments(assignments);
        if jsonb_array_length(assignments) > 0 then
          evidence := coalesce(entry->'evidence', '[]'::jsonb);
          if not (case
            when jsonb_typeof(evidence) = 'array' then exists (
              select 1
              from jsonb_array_elements(evidence) item
              join jsonb_array_elements(new.sources_snapshot) source
                on source->>'id' = item->>'sourceId'
              where item->>'fieldPath' = 'costumes'
            )
            else false
          end) and not public.performance_costume_review_valid(entry->'costumeReview') then
            raise exception 'entry costume assignments need bundled field evidence';
          end if;
        end if;
      end if;
    end loop;
  end if;

  return new;
end;
$$;

create trigger performance_validate_costume_snapshot
before insert or update on public.performance_revisions
for each row execute function public.performance_validate_costume_snapshot();

create or replace function public.performance_entry_costumes_from_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  snapshot_entry jsonb;
begin
  select value into snapshot_entry
  from public.performance_revisions revision
  cross join lateral jsonb_array_elements(coalesce(revision.performance_snapshot->'entries', '[]'::jsonb)) value
  where revision.id = new.revision_id and value->>'id' = new.id::text
  limit 1;

  if snapshot_entry is null then
    select value into snapshot_entry
    from public.performance_revisions revision
    cross join lateral jsonb_array_elements(coalesce(revision.performance_snapshot->'entries', '[]'::jsonb)) value
    where revision.id = new.revision_id and value->>'position' = new.position::text
    limit 1;
  end if;

  if snapshot_entry is null then
    if new.costumes is not null then
      raise exception 'entry costumes must be present in the revision snapshot';
    end if;
    new.costumes := null;
  elsif snapshot_entry ? 'costumes' then
    new.costumes := snapshot_entry->'costumes';
  elsif new.costumes is not null then
    raise exception 'entry costumes must be present in the revision snapshot';
  else
    new.costumes := null;
  end if;

  if snapshot_entry is null or not (snapshot_entry ? 'costumeReview') then
    new.costume_review := null;
  else
    new.costume_review := snapshot_entry->'costumeReview';
  end if;

  return new;
end;
$$;

create trigger performance_entry_costumes_snapshot
before insert or update on public.performance_revision_entries
for each row execute function public.performance_entry_costumes_from_snapshot();

alter function public.save_performance_draft(jsonb, uuid)
  rename to save_performance_draft_internal;

revoke all on function public.save_performance_draft_internal(jsonb, uuid) from public, anon, authenticated;

create function public.save_performance_draft(p_payload jsonb, p_expected_revision uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  definitions jsonb;
  definition jsonb;
  definition_id uuid;
  definition_name text;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can save performance drafts';
  end if;

  definitions := coalesce(p_payload->'costumes', '[]'::jsonb);
  if jsonb_typeof(definitions) is distinct from 'array' then
    raise exception 'costumes must be an array';
  end if;

  if exists (
    select value->>'id'
    from jsonb_array_elements(definitions) value
    group by value->>'id'
    having count(*) > 1
  ) then
    raise exception 'duplicate costume definition';
  end if;

  for definition in select value from jsonb_array_elements(definitions)
  loop
    if jsonb_typeof(definition) is distinct from 'object'
      or jsonb_typeof(definition->'id') is distinct from 'string'
      or coalesce(definition->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or jsonb_typeof(definition->'name') is distinct from 'string'
      or btrim(coalesce(definition->>'name', '')) = '' then
      raise exception 'costume definition requires a valid id and name';
    end if;

    definition_id := (definition->>'id')::uuid;
    definition_name := btrim(definition->>'name');
    insert into public.performance_costumes (id, name)
    values (definition_id, definition_name)
    on conflict (id) do nothing;

    if not exists (
      select 1 from public.performance_costumes
      where id = definition_id and name = definition_name
    ) then
      raise exception 'costume IDs are immutable';
    end if;
  end loop;

  return public.save_performance_draft_internal(p_payload, p_expected_revision);
end;
$$;

create or replace function public.performance_build_record(p_revision_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_strip_nulls(r.performance_snapshot || jsonb_build_object(
    'id', p.id,
    'eventId', p.event_id,
    'status', case when r.status = 'published' and p.current_revision_id = r.id then 'published' else case when r.status = 'draft' then 'draft' else 'unpublished' end end,
    'revisionId', r.id,
    'baseRevisionId', r.base_revision_id,
    'revisionNumber', r.revision_number,
    'entries', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', e.id,
        'position', e.position,
        'kind', e.kind,
        'songId', e.song_id,
        'rawTitle', e.raw_title,
        'lengthVariant', e.length_variant,
        'arrangement', e.arrangement,
        'tags', to_jsonb(e.tags),
        'coverStatus', e.cover_status,
        'section', e.section,
        'medleyGroup', e.medley_group,
        'memberIds', coalesce((select jsonb_agg(em.member_id order by em.member_id) from public.performance_entry_members em where em.revision_id = r.id and em.entry_id = e.id), '[]'::jsonb),
        'memberScopes', coalesce((select jsonb_object_agg(em.member_id, em.participation_scope order by em.member_id) from public.performance_entry_members em where em.revision_id = r.id and em.entry_id = e.id and em.participation_scope <> ''), '{}'::jsonb),
        'artistIds', coalesce((select jsonb_agg(ep.artist_id order by ep.artist_id) from public.performance_entry_performers ep where ep.revision_id = r.id and ep.entry_id = e.id), '[]'::jsonb),
        'durationSeconds', e.duration_seconds,
        'costumes', e.costumes,
        'costumeReview', e.costume_review,
        'evidence', public.performance_entry_evidence_json(r.id, e.id)
      )) order by e.position)
      from public.performance_revision_entries e
      where e.revision_id = r.id
    ), '[]'::jsonb),
    'participation', coalesce((
      select jsonb_agg(jsonb_build_object(
        'memberId', mp.member_id,
        'announcedStatus', mp.announced_status,
        'actualStatus', mp.actual_status,
        'reason', mp.stated_reason,
        'scope', mp.scope,
        'evidence', public.performance_entry_evidence_json(r.id, null, mp.member_id)
      ) order by mp.member_id)
      from public.performance_member_participation mp
      where mp.revision_id = r.id
    ), '[]'::jsonb),
    'sourceIds', coalesce((select jsonb_agg(rs.source_id order by rs.source_id) from public.performance_revision_sources rs where rs.revision_id = r.id), '[]'::jsonb),
    'updatedAt', coalesce(r.published_at, r.created_at)
  ))
  from public.performance_revisions r
  join public.performances p on p.id = r.performance_id
  where r.id = p_revision_id
$$;

create or replace function public.get_performance_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with base as (
    select public.performance_catalog_json(false) as value
  ), costume_ids as (
    select assignment.value->>'costumeId' as id
    from base
    cross join lateral jsonb_array_elements(coalesce(base.value->'performances', '[]'::jsonb)) as performance(value)
    cross join lateral jsonb_array_elements(coalesce(performance.value->'costumes', '[]'::jsonb)) as assignment(value)
    union
    select assignment.value->>'costumeId' as id
    from base
    cross join lateral jsonb_array_elements(coalesce(base.value->'performances', '[]'::jsonb)) as performance(value)
    cross join lateral jsonb_array_elements(coalesce(performance.value->'entries', '[]'::jsonb)) as entry(value)
    cross join lateral jsonb_array_elements(coalesce(entry.value->'costumes', '[]'::jsonb)) as assignment(value)
  )
  select base.value || jsonb_build_object(
    'costumes', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by lower(name), id)
      from public.performance_costumes
      where id::text in (select costume_ids.id from costume_ids)
    ), '[]'::jsonb)
  )
  from base
$$;

create or replace function public.get_performance_admin_catalog()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can read the performance admin catalog';
  end if;
  return public.performance_catalog_json(true) || jsonb_build_object(
    'costumes', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by lower(name), id)
      from public.performance_costumes
    ), '[]'::jsonb)
  );
end;
$$;

alter table public.performance_costumes enable row level security;
revoke all on public.performance_costumes from anon, authenticated;
grant select, insert on public.performance_costumes to service_role;

revoke all on function public.performance_validate_costume_assignments(jsonb) from public, anon, authenticated;
revoke all on function public.performance_costume_review_valid(jsonb) from public, anon, authenticated;
revoke all on function public.performance_validate_costume_snapshot() from public, anon, authenticated;
revoke all on function public.performance_entry_costumes_from_snapshot() from public, anon, authenticated;
revoke all on function public.save_performance_draft(jsonb, uuid) from public, anon;
grant execute on function public.save_performance_draft(jsonb, uuid) to authenticated;
revoke all on function public.get_performance_catalog() from public;
revoke all on function public.get_performance_admin_catalog() from public, anon;

grant execute on function public.get_performance_catalog() to anon, authenticated;
grant execute on function public.get_performance_admin_catalog() to authenticated;

commit;
