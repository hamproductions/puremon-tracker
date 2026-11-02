begin;

alter table public.performance_songs
  add column released_on date,
  add column release_evidence jsonb not null default '[]'::jsonb
    check (jsonb_typeof(release_evidence) = 'array');

create or replace function public.performance_validate_release_snapshot()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  song jsonb;
  evidence jsonb;
  source jsonb;
  released_on text;
  quote_text text;
begin
  for song in select value from jsonb_array_elements(new.songs_snapshot)
  loop
    released_on := nullif(song->>'releasedOn', '');
    if released_on is null then
      if jsonb_array_length(coalesce(song->'releaseEvidence', '[]'::jsonb)) > 0 then
        raise exception 'song release evidence requires a release date';
      end if;
      continue;
    end if;

    if released_on !~ '^\d{4}-\d{2}-\d{2}$' or released_on::date::text <> released_on then
      raise exception 'song release date must be a valid YYYY-MM-DD date';
    end if;
    if jsonb_typeof(coalesce(song->'releaseEvidence', '[]'::jsonb)) <> 'array'
      or jsonb_array_length(coalesce(song->'releaseEvidence', '[]'::jsonb)) = 0 then
      raise exception 'song release date needs official source evidence';
    end if;

    for evidence in select value from jsonb_array_elements(song->'releaseEvidence')
    loop
      quote_text := nullif(evidence->>'quote', '');
      select value into source
      from jsonb_array_elements(new.sources_snapshot)
      where value->>'id' = evidence->>'sourceId';
      if coalesce(evidence->>'fieldPath', '') <> 'releasedOn'
        or quote_text is null
        or source->>'kind' <> 'official'
        or position(quote_text in coalesce(source->>'excerpt', '')) = 0 then
        raise exception 'song release evidence must quote a bundled official source';
      end if;
    end loop;
  end loop;
  return new;
end;
$$;

create trigger performance_validate_release_snapshot
before insert or update on public.performance_revisions
for each row execute function public.performance_validate_release_snapshot();

create or replace function public.performance_apply_catalog_snapshot(p_revision_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rev public.performance_revisions%rowtype;
  item jsonb;
  member_id text;
  artist_id uuid;
  original_artist_id uuid;
  alias_value text;
begin
  select * into rev from public.performance_revisions where id = p_revision_id;

  for item in select value from jsonb_array_elements(rev.artists_snapshot)
  loop
    insert into public.performance_artists (id, name, normalized_name, kind, is_published)
    values (
      (item->>'id')::uuid,
      item->>'name',
      lower(btrim(item->>'name')),
      item->>'kind',
      true
    ) on conflict (id) do update set
      name = excluded.name,
      normalized_name = excluded.normalized_name,
      kind = excluded.kind,
      is_published = true;

    artist_id := (item->>'id')::uuid;
    for member_id in select jsonb_array_elements_text(coalesce(item->'memberIds', '[]'::jsonb))
    loop
      insert into public.performance_artist_members (artist_id, member_id, joined_on, left_on)
      select artist_id, m.id, m.joined_on, m.left_on
      from public.members m
      where m.id = member_id
      on conflict do nothing;
    end loop;
  end loop;

  for item in select value from jsonb_array_elements(rev.songs_snapshot)
  loop
    original_artist_id := null;
    if nullif(item->>'originalArtist', '') is not null then
      select id into original_artist_id
      from public.performance_artists
      where normalized_name = lower(btrim(item->>'originalArtist'))
      order by created_at, id
      limit 1;

      if original_artist_id is null then
        insert into public.performance_artists (name, normalized_name, kind, is_published)
        values (item->>'originalArtist', lower(btrim(item->>'originalArtist')), 'guest', true)
        returning id into original_artist_id;
      end if;
    end if;

    insert into public.performance_songs (
      id, title, normalized_title, reading, repertoire, original_artist_id,
      resolution_status, is_published, updated_at, released_on, release_evidence
    ) values (
      (item->>'id')::uuid,
      item->>'title',
      lower(btrim(item->>'title')),
      coalesce(item->>'reading', ''),
      coalesce(item->>'repertoire', 'unknown'),
      original_artist_id,
      'resolved',
      true,
      now(),
      nullif(item->>'releasedOn', '')::date,
      coalesce(item->'releaseEvidence', '[]'::jsonb)
    ) on conflict (id) do update set
      title = excluded.title,
      normalized_title = excluded.normalized_title,
      reading = excluded.reading,
      repertoire = excluded.repertoire,
      original_artist_id = excluded.original_artist_id,
      resolution_status = excluded.resolution_status,
      is_published = true,
      updated_at = now(),
      released_on = coalesce(excluded.released_on, performance_songs.released_on),
      release_evidence = case
        when excluded.released_on is not null then excluded.release_evidence
        else performance_songs.release_evidence
      end;

    delete from public.performance_song_aliases where song_id = (item->>'id')::uuid;
    for alias_value in select jsonb_array_elements_text(coalesce(item->'aliases', '[]'::jsonb))
    loop
      insert into public.performance_song_aliases (song_id, alias, normalized_alias)
      values ((item->>'id')::uuid, alias_value, lower(btrim(alias_value)))
      on conflict (song_id, normalized_alias) do nothing;
    end loop;
  end loop;
end;
$$;

create or replace function public.performance_catalog_json(p_admin boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with picked as (
    select distinct on (p.id)
      p.id as performance_id,
      p.event_id,
      r.id as revision_id,
      r.event_snapshot,
      r.event_version,
      r.created_at
    from public.performances p
    join public.performance_revisions r on r.performance_id = p.id
    where
      p_admin
      or (r.id = p.current_revision_id and r.status = 'published')
    order by p.id,
      case
        when p_admin and r.status = 'draft' then 0
        when r.id = p.current_revision_id then 1
        else 2
      end,
      r.revision_number desc
  ),
  picked_events as (
    select distinct on (event_id) event_id, event_snapshot
    from picked
    order by event_id, created_at desc, event_version desc
  ),
  picked_sources as (
    select distinct s.id
    from picked p
    join public.performance_revision_sources rs on rs.revision_id = p.revision_id
    join public.performance_sources s on s.id = rs.source_id
    union
    select distinct (evidence->>'sourceId')::uuid
    from picked p
    join public.performance_revision_entries e on e.revision_id = p.revision_id
    join public.performance_songs song on song.id = e.song_id and song.released_on is not null
    cross join lateral jsonb_array_elements(song.release_evidence) evidence
  )
  select jsonb_build_object(
    'version', 1,
    'members', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', m.id,
        'name', m.name,
        'nameKana', m.name_kana,
        'nickname', m.nickname,
        'color', m.color,
        'order', m."order",
        'joinedOn', m.joined_on,
        'leftOn', m.left_on
      )) order by m."order", m.id)
      from public.members m
    ), '[]'::jsonb),
    'songs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'reading', s.reading,
        'aliases', coalesce((select jsonb_agg(a.alias order by a.alias) from public.performance_song_aliases a where a.song_id = s.id), '[]'::jsonb),
        'originalArtist', oa.name,
        'repertoire', s.repertoire
      ) || case when s.released_on is not null then jsonb_build_object(
        'releasedOn', s.released_on,
        'releaseEvidence', s.release_evidence
      ) else '{}'::jsonb end order by s.normalized_title, s.id)
      from public.performance_songs s
      left join public.performance_artists oa on oa.id = s.original_artist_id
      where p_admin or (s.is_published and exists (
        select 1 from picked p
        join public.performance_revision_entries e on e.revision_id = p.revision_id
        where e.song_id = s.id
      ))
    ), '[]'::jsonb),
    'artists', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'kind', a.kind,
        'memberIds', coalesce((select jsonb_agg(am.member_id order by am.member_id) from public.performance_artist_members am where am.artist_id = a.id), '[]'::jsonb)
      ) order by a.normalized_name, a.id)
      from public.performance_artists a
      where p_admin or (a.is_published and (
        exists (
          select 1 from picked p
          join public.performance_entry_performers ep on ep.revision_id = p.revision_id
          where ep.artist_id = a.id
        ) or exists (
          select 1 from picked p
          join public.performance_revision_entries e on e.revision_id = p.revision_id
          join public.performance_songs s on s.id = e.song_id
          where s.original_artist_id = a.id
        )
      ))
    ), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(event_snapshot order by event_snapshot->>'date', event_snapshot->>'title') from picked_events), '[]'::jsonb),
    'performances', coalesce((select jsonb_agg(public.performance_build_record(revision_id) order by event_id, performance_id) from picked), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', s.id,
        'kind', s.kind,
        'url', s.url,
        'title', s.title,
        'authorMemberId', s.author_member_id,
        'postedAt', s.posted_at,
        'excerpt', s.excerpt,
        'mediaUrls', to_jsonb(s.media_urls)
      )) order by s.posted_at nulls last, s.id)
      from picked_sources ps
      join public.performance_sources s on s.id = ps.id
    ), '[]'::jsonb),
    'updatedAt', coalesce((
      select greatest(
        (select max(p.updated_at) from public.performances p),
        (select max(e.updated_at) from public.performance_events e)
      )
    ), now())
  )
$$;

revoke all on function public.performance_validate_release_snapshot() from public, anon, authenticated;

commit;
