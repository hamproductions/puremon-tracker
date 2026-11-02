create or replace function public.performance_revision_source_slots(p_revision_id uuid)
returns table(source_id uuid, slot_index integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (slot->>'sourceId')::uuid, (slot->>'slotIndex')::integer
  from public.performance_revisions r
  cross join lateral jsonb_array_elements(coalesce(r.performance_snapshot->'sourceSlots', '[]'::jsonb)) slot
  where r.id = p_revision_id
  union
  select distinct p.source_id, 0
  from public.performance_revisions r
  join public.performance_evidence e on e.revision_id = r.id and e.entry_id is not null
  join public.performance_revision_entries entry on entry.revision_id = r.id and entry.id = e.entry_id and entry.position = 1
  join public.performance_source_posts p on p.post_id = e.source_post_id
    and r.performance_snapshot->'entries'->0->'evidence'->0->>'sourceId' = p.source_id::text
  join lateral (
    select x.candidates->'slots' as slots
    from public.performance_extractions x
    where x.source_post_id = p.post_id and x.extractor_version = 'performance-inbox-v1'
      and jsonb_typeof(x.candidates->'slots') = 'array'
    order by x.created_at desc, x.id desc limit 1
  ) extraction on jsonb_array_length(extraction.slots) = 1
  where r.id = p_revision_id and not (r.performance_snapshot ? 'sourceSlots')
$$;

create or replace function public.performance_active_source_slots()
returns table(source_id uuid, slot_index integer, performance_id uuid, revision_id uuid, match_status text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with active as (
    select p.id as performance_id, r.id as revision_id, 'published'::text as match_status, 0 as priority
    from public.performances p join public.performance_revisions r on r.id = p.current_revision_id and r.status = 'published'
    union all
    select p.id, d.id, 'draft', 1
    from public.performances p
    join lateral (select r.id from public.performance_revisions r where r.performance_id = p.id and r.status = 'draft' order by r.revision_number desc limit 1) d on true
    union all
    select p.id, u.id, 'unpublished', 2
    from public.performances p
    join lateral (select r.id from public.performance_revisions r where r.performance_id = p.id and r.status = 'unpublished' order by r.revision_number desc limit 1) u on true
    where p.current_revision_id is null and not exists (select 1 from public.performance_revisions r where r.performance_id = p.id and r.status = 'draft')
  )
  select distinct on (a.performance_id, s.source_id, s.slot_index)
    s.source_id, s.slot_index, a.performance_id, a.revision_id, a.match_status
  from active a cross join lateral public.performance_revision_source_slots(a.revision_id) s
  order by a.performance_id, s.source_id, s.slot_index, a.priority
$$;

create or replace function public.performance_validate_source_slots(p_revision_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_revision public.performance_revisions%rowtype;
  v_slots jsonb;
begin
  select * into strict v_revision from public.performance_revisions where id = p_revision_id;
  v_slots := coalesce(v_revision.performance_snapshot->'sourceSlots', '[]'::jsonb);
  if jsonb_typeof(v_slots) is distinct from 'array' then
    raise exception 'sourceSlots must be an array';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_slots) slot
    where jsonb_typeof(slot) is distinct from 'object'
      or jsonb_typeof(slot->'sourceId') is distinct from 'string'
      or coalesce(slot->>'sourceId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(slot->'slotIndex') is distinct from 'number'
      or coalesce(slot->>'slotIndex', '') !~ '^(0|[1-9][0-9]*)$'
      or length(slot->>'slotIndex') > 9
  ) then
    raise exception 'sourceSlots requires sourceId and non-negative integer slotIndex';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_slots) slot
    group by (slot->>'sourceId')::uuid, (slot->>'slotIndex')::integer having count(*) > 1
  ) then
    raise exception 'duplicate source slot';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_slots) slot
    where not exists (
      select 1 from public.performance_revision_sources rs
      join public.performance_sources s on s.id = rs.source_id and s.kind = 'tweet'
      join public.performance_source_posts p on p.source_id = s.id
      join public.performance_member_accounts a on a.id = p.member_account_id and a.platform = 'x'
        and a.platform_user_id = p.author_user_id and a.member_id = s.author_member_id and a.verified_at is not null
      join lateral (
        select x.candidates->'slots' as slots from public.performance_extractions x
        where x.source_post_id = p.post_id and x.extractor_version = 'performance-inbox-v1'
          and jsonb_typeof(x.candidates->'slots') = 'array'
        order by x.created_at desc, x.id desc limit 1
      ) extraction on true
      where rs.revision_id = p_revision_id and s.id = (slot->>'sourceId')::uuid
        and (slot->>'slotIndex')::integer < jsonb_array_length(extraction.slots)
    )
  ) then
    raise exception 'source slot must reference a verified tweet source and an extracted slot';
  end if;
  perform p.post_id from public.performance_source_posts p
  join public.performance_revision_source_slots(p_revision_id) slots on slots.source_id = p.source_id
  order by p.post_id for update of p;
  if exists (
    select 1 from public.performance_revision_source_slots(p_revision_id) own
    join public.performance_active_source_slots() other on other.source_id = own.source_id and other.slot_index = own.slot_index
    where other.performance_id <> v_revision.performance_id
  ) then
    raise exception 'source slot is already assigned to another performance';
  end if;
end;
$$;

create or replace function public.save_performance_draft(p_payload jsonb, p_expected_revision uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event jsonb;
  v_performance jsonb;
  v_songs jsonb;
  v_artists jsonb;
  v_sources jsonb;
  v_entries jsonb;
  v_participation jsonb;
  v_performance_evidence jsonb;
  v_event_id uuid;
  v_performance_id uuid;
  v_revision_id uuid;
  v_venue_id uuid;
  v_original_artist_id uuid;
  v_expected_event_version integer;
  v_current_event_version integer;
  v_revision_number integer;
  v_sibling_revisions jsonb;
  v_event_snapshot jsonb;
  v_performance_snapshot jsonb;
  v_source jsonb;
  v_song jsonb;
  v_artist jsonb;
  v_entry jsonb;
  v_performer_id uuid;
  v_entry_id uuid;
  v_member_id text;
  v_member_scopes jsonb;
  v_post_id text;
  v_source_id uuid;
  v_payload_revision_id uuid;
  v_source_kind text;
  v_url text;
  v_account_member_id text;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can save performance drafts';
  end if;

  if jsonb_typeof(p_payload) is distinct from 'object'
    or jsonb_typeof(p_payload->'event') is distinct from 'object'
    or jsonb_typeof(p_payload->'performance') is distinct from 'object' then
    raise exception 'draft payload requires event and performance objects';
  end if;

  v_event := p_payload->'event';
  v_performance := p_payload->'performance';
  v_songs := coalesce(p_payload->'songs', '[]'::jsonb);
  v_artists := coalesce(p_payload->'artists', '[]'::jsonb);
  v_sources := coalesce(p_payload->'sources', '[]'::jsonb);
  v_entries := coalesce(v_performance->'entries', '[]'::jsonb);
  v_participation := coalesce(v_performance->'participation', '[]'::jsonb);
  v_performance_evidence := coalesce(v_performance->'evidence', '[]'::jsonb);

  if jsonb_typeof(v_songs) <> 'array'
    or jsonb_typeof(v_artists) <> 'array'
    or jsonb_typeof(v_sources) <> 'array'
    or jsonb_typeof(v_entries) <> 'array'
    or jsonb_typeof(v_participation) <> 'array'
    or jsonb_typeof(v_performance_evidence) <> 'array' then
    raise exception 'songs, artists, sources, entries, participation and performance evidence must be arrays';
  end if;

  v_event_id := (v_event->>'id')::uuid;
  v_performance_id := (v_performance->>'id')::uuid;
  v_expected_event_version := (p_payload->>'expectedEventVersion')::integer;
  if v_expected_event_version is null or v_expected_event_version < 0 then
    raise exception 'expectedEventVersion must be a non-negative integer';
  end if;

  if (v_performance->>'eventId')::uuid is distinct from v_event_id then
    raise exception 'performance eventId must match event id';
  end if;

  if coalesce(v_event->>'title', '') = ''
    or coalesce(v_event->>'date', '') = ''
    or coalesce(v_event->>'venueName', '') = '' then
    raise exception 'event title, date and venueName are required';
  end if;

  if coalesce(v_event->>'format', '') not in ('oneman', 'twoman', 'taiban', 'festival', 'other', 'unknown')
    or coalesce(v_event->>'organizerRole', '') not in ('host', 'cohost', 'guest', 'unknown')
    or coalesce(v_event->>'access', '') not in ('in_person', 'stream', 'hybrid', 'unknown')
    or coalesce(v_event->>'status', '') not in ('scheduled', 'completed', 'cancelled', 'postponed') then
    raise exception 'event contains an unsupported classification';
  end if;

  if jsonb_typeof(coalesce(v_event->'occasions', '[]'::jsonb)) <> 'array'
    or jsonb_typeof(coalesce(v_event->'evidence', '[]'::jsonb)) <> 'array' then
    raise exception 'event occasions and evidence must be arrays';
  end if;

  if coalesce(v_performance->>'durationBasis', '') not in ('scheduled', 'actual', 'unknown')
    or coalesce(v_performance->>'completeness', '') not in ('complete', 'partial', 'unknown') then
    raise exception 'performance contains an unsupported duration basis or completeness';
  end if;

  if jsonb_typeof(v_performance->'label') is distinct from 'string' then
    raise exception 'performance label must be a string';
  end if;

  v_payload_revision_id := nullif(v_performance->>'revisionId', '')::uuid;

  insert into public.performance_events (id, venue_id)
  values (v_event_id, null)
  on conflict (id) do nothing;

  perform 1
  from public.performance_events
  where id = v_event_id
  for update;

  perform p.id
  from public.performances p
  where p.event_id = v_event_id
  order by p.id
  for update;

  perform p.post_id
  from public.performance_source_posts p
  where exists (
    select 1 from jsonb_array_elements(v_sources) source
    where source->>'id' = p.source_id::text
  ) or exists (
    select 1 from jsonb_path_query(p_payload, '$.**.evidence[*].sourceId') source_id
    where source_id #>> '{}' = p.source_id::text
  )
  order by p.post_id
  for update;

  insert into public.performance_venues (name, normalized_name, region)
  values (v_event->>'venueName', lower(btrim(v_event->>'venueName')), coalesce(v_event->>'region', ''))
  on conflict (normalized_name) do nothing;

  select id into v_venue_id
  from public.performance_venues
  where normalized_name = lower(btrim(v_event->>'venueName'));

  insert into public.performance_event_versions (event_id, version, snapshot)
  values (v_event_id, 0, '{}'::jsonb)
  on conflict (event_id, version) do nothing;

  select current_version into v_current_event_version
  from public.performance_events
  where id = v_event_id;

  if v_current_event_version <> v_expected_event_version then
    raise exception 'event changed since draft editing began';
  end if;

  if v_current_event_version > 0 and not exists (
    select 1 from public.performance_event_versions
    where event_id = v_event_id and version = v_current_event_version
  ) then
    raise exception 'published event version is missing';
  end if;

  insert into public.performances (id, event_id)
  values (v_performance_id, v_event_id)
  on conflict (id) do nothing;

  if not exists (
    select 1 from public.performances
    where id = v_performance_id and event_id = v_event_id
  ) then
    raise exception 'performance id is already attached to another event';
  end if;

  if p_expected_revision is null and exists (
    select 1 from public.performances
    where id = v_performance_id and current_revision_id is not null
  ) then
    raise exception 'expected published revision is required';
  end if;

  if p_expected_revision is not null and not exists (
    select 1 from public.performances
    where id = v_performance_id and current_revision_id = p_expected_revision
  ) then
    raise exception 'performance changed since draft editing began';
  end if;

  if exists (
    select 1 from public.performance_revisions r
    where r.performance_id = v_performance_id and r.status = 'draft'
  ) then
    if v_payload_revision_id is distinct from (
      select r.id
      from public.performance_revisions r
      where r.performance_id = v_performance_id and r.status = 'draft'
      order by r.revision_number desc
      limit 1
    ) then
      raise exception 'draft changed since editing began';
    end if;
  elsif v_payload_revision_id is distinct from p_expected_revision then
    raise exception 'published revision does not match draft baseline';
  end if;

  select coalesce(jsonb_object_agg(p.id::text, coalesce(to_jsonb(p.current_revision_id), 'null'::jsonb)), '{}'::jsonb)
  into v_sibling_revisions
  from public.performances p
  where p.event_id = v_event_id and p.id <> v_performance_id;

  select coalesce(max(revision_number), 0) + 1 into v_revision_number
  from public.performance_revisions
  where performance_id = v_performance_id;

  v_event_snapshot := jsonb_set(v_event, '{version}', to_jsonb(v_current_event_version), true);
  v_performance_snapshot := jsonb_set(
    jsonb_set(
      jsonb_set(v_performance, '{status}', to_jsonb('draft'::text), true),
      '{revisionNumber}', to_jsonb(v_revision_number), true
    ),
    '{revisionId}', 'null'::jsonb, true
  );

  insert into public.performance_revisions (
    performance_id, event_id, revision_number, status, base_revision_id, event_version,
    base_event_version, expected_sibling_revisions, event_snapshot,
    performance_snapshot, songs_snapshot, artists_snapshot, sources_snapshot, created_by
  ) values (
    v_performance_id, v_event_id, v_revision_number, 'draft', p_expected_revision, v_current_event_version,
    v_current_event_version, v_sibling_revisions, v_event_snapshot,
    v_performance_snapshot, v_songs, v_artists, v_sources, auth.uid()
  ) returning id into v_revision_id;

  v_performance_snapshot := jsonb_set(v_performance_snapshot, '{revisionId}', to_jsonb(v_revision_id), true);
  update public.performance_revisions
  set performance_snapshot = v_performance_snapshot
  where id = v_revision_id;

  for v_artist in select value from jsonb_array_elements(v_artists)
  loop
    insert into public.performance_artists (id, name, normalized_name, kind)
    values (
      (v_artist->>'id')::uuid,
      v_artist->>'name',
      lower(btrim(v_artist->>'name')),
      v_artist->>'kind'
    )
    on conflict (id) do nothing;
  end loop;

  for v_song in select value from jsonb_array_elements(v_songs)
  loop
    v_original_artist_id := null;
    if nullif(v_song->>'originalArtist', '') is not null then
      select id into v_original_artist_id
      from public.performance_artists
      where normalized_name = lower(btrim(v_song->>'originalArtist'))
      order by created_at, id
      limit 1;

      if v_original_artist_id is null then
        insert into public.performance_artists (name, normalized_name, kind)
        values (v_song->>'originalArtist', lower(btrim(v_song->>'originalArtist')), 'guest')
        returning id into v_original_artist_id;
      end if;
    end if;

    insert into public.performance_songs (
      id, title, normalized_title, reading, repertoire, original_artist_id, resolution_status
    ) values (
      (v_song->>'id')::uuid,
      v_song->>'title',
      lower(btrim(v_song->>'title')),
      coalesce(v_song->>'reading', ''),
      coalesce(v_song->>'repertoire', 'unknown'),
      v_original_artist_id,
      'resolved'
    ) on conflict (id) do nothing;

  end loop;

  for v_source in select value from jsonb_array_elements(v_sources)
  loop
    v_source_id := (v_source->>'id')::uuid;
    v_source_kind := v_source->>'kind';
    v_url := v_source->>'url';
    v_account_member_id := nullif(v_source->>'authorMemberId', '');

    if v_source_kind not in ('tweet', 'official', 'eventernote') or coalesce(v_url, '') = '' then
      raise exception 'source kind and URL are required';
    end if;

    insert into public.performance_sources (id, kind, url, title, author_member_id, posted_at, excerpt, media_urls)
    values (
      v_source_id,
      v_source_kind,
      v_url,
      coalesce(v_source->>'title', ''),
      v_account_member_id,
      nullif(v_source->>'postedAt', '')::timestamptz,
      nullif(v_source->>'excerpt', ''),
      array(select jsonb_array_elements_text(coalesce(v_source->'mediaUrls', '[]'::jsonb)))
    ) on conflict (id) do nothing;

    if v_source_kind = 'tweet' then
      v_post_id := substring(v_url from '/status/([^/?#]+)');
      if v_post_id is null then
        raise exception 'tweet source URL must identify an exact post';
      end if;

      if not exists (
        select 1
        from public.performance_source_posts p
        join public.performance_member_accounts a on a.id = p.member_account_id
        where p.source_id = v_source_id
          and p.post_id = v_post_id
          and a.member_id = v_account_member_id
          and a.verified_at is not null
          and p.author_user_id = a.platform_user_id
      ) then
        raise exception 'tweet source must be fetched from a verified allowlisted member account';
      end if;
    else
      insert into public.performance_source_documents (source_id, source_kind)
      values (v_source_id, v_source_kind)
      on conflict (source_id) do nothing;
    end if;
  end loop;

  insert into public.performance_revision_sources (revision_id, source_id)
  select v_revision_id, (value->>'id')::uuid
  from jsonb_array_elements(v_sources)
  on conflict do nothing;

  for v_entry in select value from jsonb_array_elements(v_entries)
  loop
    v_member_scopes := coalesce(v_entry->'memberScopes', '{}'::jsonb);
    if jsonb_typeof(v_member_scopes) is distinct from 'object'
      or jsonb_typeof(coalesce(v_entry->'memberIds', '[]'::jsonb)) is distinct from 'array' then
      raise exception 'entry memberScopes must be an object and memberIds must be an array';
    end if;

    if exists (
      select 1
      from jsonb_each(v_member_scopes) as scope(member_id, scope_value)
      where jsonb_typeof(scope.scope_value) is distinct from 'string'
        or btrim(scope.scope_value #>> '{}', E' \t\n\r\f') = ''
        or char_length(scope.scope_value #>> '{}') > 500
        or not exists (
          select 1
          from jsonb_array_elements_text(coalesce(v_entry->'memberIds', '[]'::jsonb)) as member(value)
          where member.value = scope.member_id
        )
    ) then
      raise exception 'entry memberScopes must name selected members and contain non-empty strings up to 500 characters';
    end if;

    v_entry_id := coalesce(nullif(v_entry->>'id', '')::uuid, gen_random_uuid());

    insert into public.performance_revision_entries (
      id, revision_id, position, kind, song_id, raw_title, length_variant,
      arrangement, cover_status, section, medley_group, duration_seconds
    ) values (
      v_entry_id,
      v_revision_id,
      (v_entry->>'position')::integer,
      v_entry->>'kind',
      nullif(v_entry->>'songId', '')::uuid,
      coalesce(v_entry->>'rawTitle', ''),
      coalesce(v_entry->>'lengthVariant', 'unspecified'),
      coalesce(v_entry->>'arrangement', ''),
      coalesce(v_entry->>'coverStatus', 'unknown'),
      coalesce(v_entry->>'section', 'main'),
      coalesce(v_entry->>'medleyGroup', ''),
      nullif(v_entry->>'durationSeconds', '')::integer
    );

    for v_performer_id in select jsonb_array_elements_text(coalesce(v_entry->'artistIds', '[]'::jsonb))::uuid
    loop
      insert into public.performance_entry_performers (revision_id, entry_id, artist_id)
      values (v_revision_id, v_entry_id, v_performer_id)
      on conflict do nothing;
    end loop;

    for v_member_id in select jsonb_array_elements_text(coalesce(v_entry->'memberIds', '[]'::jsonb))
    loop
      insert into public.performance_entry_members (revision_id, entry_id, member_id, participation_scope)
      values (v_revision_id, v_entry_id, v_member_id, coalesce(v_member_scopes->>v_member_id, ''))
      on conflict do nothing;
    end loop;

    perform public.performance_add_evidence(v_revision_id, v_entry->'evidence', v_entry_id, null);
  end loop;

  for v_entry in select value from jsonb_array_elements(v_participation)
  loop
    v_member_id := v_entry->>'memberId';
    insert into public.performance_member_participation (
      revision_id, member_id, announced_status, actual_status, stated_reason, scope
    ) values (
      v_revision_id,
      v_member_id,
      coalesce(v_entry->>'announcedStatus', 'unknown'),
      coalesce(v_entry->>'actualStatus', 'unknown'),
      coalesce(v_entry->>'reason', ''),
      coalesce(v_entry->>'scope', '')
    );
    perform public.performance_add_evidence(v_revision_id, v_entry->'evidence', null, v_member_id);
  end loop;

  perform public.performance_add_evidence(v_revision_id, v_performance_evidence, null, null);
  perform public.performance_add_evidence(v_revision_id, v_event->'evidence', null, null);
  perform public.performance_validate_source_slots(v_revision_id);

  return public.performance_build_record(v_revision_id);
end;
$$;

create or replace function public.publish_performance_revision(p_revision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_revision public.performance_revisions%rowtype;
  v_initial_event_id uuid;
  v_initial_performance_id uuid;
  v_event_version integer;
  v_current_snapshot jsonb;
  v_new_event_version integer;
  v_siblings jsonb;
  v_sibling record;
  v_cloned_revision_id uuid;
  v_record jsonb;
  v_event_changed boolean;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can publish performance revisions';
  end if;

  select * into v_revision
  from public.performance_revisions
  where id = p_revision_id;

  if not found or v_revision.status <> 'draft' then
    raise exception 'a draft performance revision is required';
  end if;

  v_initial_event_id := v_revision.event_id;
  v_initial_performance_id := v_revision.performance_id;

  perform 1
  from public.performance_events e
  where e.id = v_initial_event_id
  for update;

  perform p.id
  from public.performances p
  where p.event_id = v_initial_event_id
  order by p.id
  for update;

  select * into v_revision
  from public.performance_revisions
  where id = p_revision_id
  for update;

  if not found or v_revision.status <> 'draft' then
    raise exception 'a draft performance revision is required';
  end if;

  if v_revision.event_id is distinct from v_initial_event_id
    or v_revision.performance_id is distinct from v_initial_performance_id
    or not exists (
      select 1 from public.performances p
      where p.id = v_revision.performance_id and p.event_id = v_revision.event_id
    ) then
    raise exception 'draft event or performance identity changed while acquiring locks';
  end if;

  select current_version into v_event_version
  from public.performance_events
  where id = v_revision.event_id;

  if v_event_version is distinct from v_revision.base_event_version then
    raise exception 'event changed after this draft was saved';
  end if;

  if (select current_revision_id from public.performances where id = v_revision.performance_id)
    is distinct from v_revision.base_revision_id then
    raise exception 'performance changed after this draft was saved';
  end if;

  select coalesce(jsonb_object_agg(p.id::text, coalesce(to_jsonb(p.current_revision_id), 'null'::jsonb)), '{}'::jsonb)
  into v_siblings
  from public.performances p
  where p.event_id = v_revision.event_id
    and p.id <> v_revision.performance_id;

  if v_siblings is distinct from v_revision.expected_sibling_revisions then
    raise exception 'a sibling performance changed after this draft was saved';
  end if;

  if v_event_version = 0 then
    v_current_snapshot := '{}'::jsonb;
  else
    select snapshot into v_current_snapshot
    from public.performance_event_versions
    where event_id = v_revision.event_id and version = v_event_version;
  end if;

  v_event_changed := (v_revision.event_snapshot - 'version') is distinct from (coalesce(v_current_snapshot, '{}'::jsonb) - 'version');
  v_new_event_version := v_event_version;

  perform post.post_id
  from public.performance_source_posts post
  where exists (
    select 1 from public.performance_revisions r
    join public.performances p on p.id = r.performance_id
    where (r.id = v_revision.id or (p.event_id = v_revision.event_id and r.id = p.current_revision_id))
      and (
        exists (select 1 from public.performance_revision_sources rs where rs.revision_id = r.id and rs.source_id = post.source_id)
        or exists (select 1 from public.performance_evidence e where e.revision_id = r.id and e.source_post_id = post.post_id)
      )
  )
  order by post.post_id
  for update;

  perform public.performance_validate_source_slots(v_revision.id);
  perform public.performance_apply_catalog_snapshot(v_revision.id);

  if v_event_changed then
    v_new_event_version := v_event_version + 1;
    perform public.performance_apply_event_snapshot(
      v_revision.event_id,
      v_new_event_version,
      v_revision.event_snapshot,
      auth.uid()
    );

    for v_sibling in
      select p.id as performance_id, p.current_revision_id
      from public.performances p
      where p.event_id = v_revision.event_id
        and p.id <> v_revision.performance_id
        and p.current_revision_id is not null
      order by p.id
    loop
      v_cloned_revision_id := public.performance_clone_revision(
        v_sibling.current_revision_id,
        v_new_event_version,
        v_revision.event_snapshot,
        'published'
      );

      update public.performance_revisions
      set status = 'unpublished'
      where id = v_sibling.current_revision_id;

      update public.performances
      set current_revision_id = v_cloned_revision_id,
          current_revision_number = (select revision_number from public.performance_revisions where id = v_cloned_revision_id),
          updated_at = now()
      where id = v_sibling.performance_id;
    end loop;
  end if;

  update public.performance_revisions
  set status = 'superseded'
  where performance_id = v_revision.performance_id
    and status = 'draft'
    and id <> v_revision.id;

  update public.performance_revisions
  set status = 'unpublished'
  where performance_id = v_revision.performance_id
    and id = (select current_revision_id from public.performances where id = v_revision.performance_id)
    and id <> v_revision.id;

  update public.performance_revisions
  set status = 'published',
      event_version = v_new_event_version,
      event_snapshot = jsonb_set(v_revision.event_snapshot, '{version}', to_jsonb(v_new_event_version), true),
      performance_snapshot = jsonb_set(
        jsonb_set(v_revision.performance_snapshot, '{status}', to_jsonb('published'::text), true),
        '{revisionId}', to_jsonb(v_revision.id), true
      ),
      published_at = now()
  where id = v_revision.id;

  update public.performances
  set current_revision_id = v_revision.id,
      current_revision_number = v_revision.revision_number,
      updated_at = now()
  where id = v_revision.performance_id;

  v_record := public.performance_build_record(v_revision.id);
  return v_record;
end;
$$;

create or replace function public.restore_performance_revision(p_revision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_source public.performance_revisions%rowtype;
  v_current_event_version integer;
  v_siblings jsonb;
  v_new_revision_id uuid;
  v_revision_number integer;
  v_event_snapshot jsonb;
  v_performance_snapshot jsonb;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can restore performance revisions';
  end if;

  select * into v_source from public.performance_revisions where id = p_revision_id;
  if not found then
    raise exception 'performance revision does not exist';
  end if;

  perform 1 from public.performance_events where id = v_source.event_id for update;
  perform p.id from public.performances p where p.event_id = v_source.event_id order by p.id for update;

  select current_version into v_current_event_version
  from public.performance_events where id = v_source.event_id;

  select coalesce(jsonb_object_agg(p.id::text, coalesce(to_jsonb(p.current_revision_id), 'null'::jsonb)), '{}'::jsonb)
  into v_siblings
  from public.performances p
  where p.event_id = v_source.event_id and p.id <> v_source.performance_id;

  perform post.post_id
  from public.performance_source_posts post
  where exists (select 1 from public.performance_revision_sources rs where rs.revision_id = p_revision_id and rs.source_id = post.source_id)
    or exists (select 1 from public.performance_evidence e where e.revision_id = p_revision_id and e.source_post_id = post.post_id)
  order by post.post_id
  for update;

  v_event_snapshot := jsonb_set(v_source.event_snapshot, '{version}', to_jsonb(v_current_event_version), true);
  v_new_revision_id := public.performance_clone_revision(
    p_revision_id,
    v_current_event_version,
    v_event_snapshot,
    'draft'
  );

  select revision_number into v_revision_number
  from public.performance_revisions where id = v_new_revision_id;

  v_performance_snapshot := jsonb_set(
    jsonb_set(
      jsonb_set(v_source.performance_snapshot, '{status}', to_jsonb('draft'::text), true),
      '{revisionId}', to_jsonb(v_new_revision_id), true
    ),
    '{revisionNumber}', to_jsonb(v_revision_number), true
  );

  update public.performance_revisions
  set base_event_version = v_current_event_version,
      base_revision_id = (select current_revision_id from public.performances where id = v_source.performance_id),
      expected_sibling_revisions = v_siblings,
      performance_snapshot = v_performance_snapshot
  where id = v_new_revision_id;

  perform public.performance_validate_source_slots(v_new_revision_id);
  return public.performance_build_record(v_new_revision_id);
end;
$$;

create or replace function public.get_performance_ingest_inbox()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can read the performance ingest inbox';
  end if;
  return coalesce((
    with bindings as materialized (select * from public.performance_active_source_slots())
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'postId', inbox.post_id,
      'source', jsonb_build_object('id', inbox.source_id, 'kind', inbox.kind, 'url', inbox.url,
        'title', inbox.title, 'authorMemberId', inbox.author_member_id,
        'postedAt', coalesce(inbox.source_posted_at, inbox.posted_at),
        'excerpt', coalesce(inbox.excerpt, inbox.raw_text), 'mediaUrls', to_jsonb(inbox.media_urls)),
      'text', inbox.raw_text, 'postedAt', inbox.posted_at, 'slots', inbox.slots
    )) order by inbox.posted_at desc, inbox.post_id desc)
    from (
      select p.post_id, s.id as source_id, s.kind, s.url, s.title, s.author_member_id,
        s.posted_at as source_posted_at, s.excerpt, s.media_urls, p.raw_text, p.posted_at,
        case when extraction.slots is null then null else coalesce((
          select jsonb_agg(slot.value || jsonb_strip_nulls(jsonb_build_object(
            'slotIndex', slot.ordinality - 1, 'matchStatus', coalesce(binding.match_status, 'unmatched'),
            'performanceId', binding.performance_id, 'revisionId', binding.revision_id
          )) order by slot.ordinality)
          from jsonb_array_elements(extraction.slots) with ordinality slot(value, ordinality)
          left join lateral (
            select b.* from bindings b
            where b.source_id = s.id and b.slot_index = slot.ordinality - 1
            order by case b.match_status when 'published' then 0 when 'draft' then 1 else 2 end, b.performance_id
            limit 1
          ) binding on true
        ), '[]'::jsonb) end as slots
      from public.performance_source_posts p
      join public.performance_member_accounts a on a.id = p.member_account_id and a.platform_user_id = p.author_user_id
        and a.platform = 'x' and a.verified_at is not null
      join public.performance_sources s on s.id = p.source_id and s.kind = 'tweet' and s.author_member_id = a.member_id
      left join lateral (
        select x.candidates->'slots' as slots from public.performance_extractions x
        where x.source_post_id = p.post_id and x.extractor_version = 'performance-inbox-v1'
          and jsonb_typeof(x.candidates->'slots') = 'array'
        order by x.created_at desc, x.id desc limit 1
      ) extraction on true
      where ((extraction.slots is null or jsonb_array_length(extraction.slots) = 0) and p.raw_text like '%#ピュアモンセトリ%')
        or exists (
          select 1 from jsonb_array_elements(coalesce(extraction.slots, '[]'::jsonb)) with ordinality slot(value, ordinality)
          where not exists (select 1 from bindings b
            where b.source_id = s.id and b.slot_index = slot.ordinality - 1)
        )
      order by p.posted_at desc, p.post_id desc limit 200
    ) inbox
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.performance_revision_source_slots(uuid) from public, anon, authenticated;
revoke all on function public.performance_active_source_slots() from public, anon, authenticated;
revoke all on function public.performance_validate_source_slots(uuid) from public, anon, authenticated;
