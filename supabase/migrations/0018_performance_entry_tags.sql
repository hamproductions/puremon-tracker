begin;

alter table public.performance_revision_entries
  add column tags text[] not null default '{}'::text[]
  check (tags <@ array['debut']::text[] and cardinality(tags) <= 1);

create or replace function public.performance_entry_tags_from_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  revision public.performance_revisions%rowtype;
  snapshot_entry jsonb;
  tag_values jsonb;
  song_title text;
begin
  select * into revision from public.performance_revisions where id = new.revision_id;
  select value into snapshot_entry
  from jsonb_array_elements(coalesce(revision.performance_snapshot->'entries', '[]'::jsonb))
  where value->>'id' = new.id::text;
  tag_values := coalesce(snapshot_entry->'tags', '[]'::jsonb);
  if jsonb_typeof(tag_values) is distinct from 'array' or exists (
    select 1 from jsonb_array_elements(tag_values) tag
    where jsonb_typeof(tag) is distinct from 'string' or tag #>> '{}' <> 'debut'
  ) or jsonb_array_length(tag_values) > 1 then
    raise exception 'unsupported song entry tags';
  end if;
  new.tags := array(select jsonb_array_elements_text(tag_values));
  if 'debut' = any(new.tags) then
    select value->>'title' into song_title
    from jsonb_array_elements(revision.songs_snapshot)
    where value->>'id' = new.song_id::text;
    if new.kind <> 'song' or song_title is null or song_title not in ('しゅがぴゅあ', 'カナリアンフライト', '君がいた渚') then
      raise exception 'debut tags are restricted to Sugar Pure release songs';
    end if;
    if not exists (
      select 1
      from jsonb_array_elements(coalesce(snapshot_entry->'evidence', '[]'::jsonb)) evidence
      join jsonb_array_elements(revision.sources_snapshot) source on source->>'id' = evidence->>'sourceId'
      where evidence->>'fieldPath' = 'tags.debut'
        and coalesce(evidence->>'quote', '') <> ''
        and position(song_title in evidence->>'quote') > 0
        and evidence->>'quote' ~ '(初披露|初お披露目|新曲(.|\n)*お披露目)'
        and position(evidence->>'quote' in coalesce(source->>'excerpt', '')) > 0
        and source->>'kind' in ('tweet', 'official')
    ) then
      raise exception 'debut tag needs exact first-performance evidence';
    end if;
  end if;
  return new;
end;
$$;

create trigger performance_entry_tags_snapshot
before insert on public.performance_revision_entries
for each row execute function public.performance_entry_tags_from_snapshot();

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

revoke all on function public.performance_entry_tags_from_snapshot() from public, anon, authenticated;

commit;
