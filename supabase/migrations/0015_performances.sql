alter table public.members
  add column if not exists joined_on date,
  add column if not exists left_on date;

insert into public.members (id, name, name_kana, nickname, color, "order", joined_on, left_on)
values ('miyu', '吉咲みゆ', '', '', '#2BCBE6', 7, '2018-05-30', '2025-04-27')
on conflict (id) do nothing;

create table public.performance_venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null unique,
  region text not null default '',
  created_at timestamptz not null default now()
);

create table public.performance_member_accounts (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members (id) on delete restrict,
  platform text not null default 'x' check (platform = 'x'),
  platform_user_id text not null,
  verified_handles text[] not null default '{}',
  verification_source text not null,
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz not null,
  active_from date,
  active_to date,
  created_at timestamptz not null default now(),
  check (active_to is null or active_from is null or active_to >= active_from),
  unique (platform, platform_user_id),
  unique (platform_user_id)
);

create table public.performance_events (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid references public.performance_venues (id) on delete set null,
  current_version integer not null default 0 check (current_version >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.performance_event_versions (
  event_id uuid not null references public.performance_events (id) on delete cascade,
  version integer not null check (version >= 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, version)
);

create table public.performance_tags (
  id uuid primary key default gen_random_uuid(),
  axis text not null check (axis in ('format', 'organizer', 'occasion', 'access')),
  value text not null,
  normalized_value text not null,
  unique (axis, normalized_value)
);

create table public.performance_event_tags (
  event_id uuid not null,
  event_version integer not null,
  tag_id uuid not null references public.performance_tags (id) on delete restrict,
  primary key (event_id, event_version, tag_id),
  foreign key (event_id, event_version) references public.performance_event_versions (event_id, version) on delete cascade
);

create table public.performance_external_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.performance_events (id) on delete set null,
  provider text not null,
  external_id text not null,
  url text not null,
  fetched_at timestamptz,
  match_status text not null default 'unmatched' check (match_status in ('matched', 'unmatched', 'review_needed')),
  match_reason text not null default '',
  content_hash text,
  unique (provider, external_id)
);

create table public.performance_artists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  kind text not null check (kind in ('group', 'unit', 'solo', 'guest')),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.performance_artist_members (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.performance_artists (id) on delete cascade,
  member_id text not null references public.members (id) on delete restrict,
  joined_on date,
  left_on date,
  unique nulls not distinct (artist_id, member_id, joined_on),
  check (left_on is null or joined_on is null or left_on >= joined_on)
);

create table public.performance_songs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  normalized_title text not null,
  reading text not null default '',
  repertoire text not null default 'unknown' check (repertoire in ('original', 'external', 'unknown')),
  original_artist_id uuid references public.performance_artists (id) on delete set null,
  resolution_status text not null default 'resolved' check (resolution_status in ('resolved', 'unresolved', 'review_needed')),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index performance_songs_normalized_title_idx on public.performance_songs (normalized_title);

create table public.performance_song_aliases (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.performance_songs (id) on delete cascade,
  alias text not null,
  normalized_alias text not null,
  language text not null default '',
  created_at timestamptz not null default now(),
  unique (song_id, normalized_alias)
);

create index performance_song_aliases_normalized_idx on public.performance_song_aliases (normalized_alias);

create table public.performance_song_credits (
  song_id uuid not null references public.performance_songs (id) on delete cascade,
  artist_id uuid not null references public.performance_artists (id) on delete restrict,
  role text not null default 'original_artist',
  primary key (song_id, artist_id, role)
);

create table public.performances (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.performance_events (id) on delete cascade,
  current_revision_id uuid,
  current_revision_number integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, event_id)
);

create table public.performance_revisions (
  id uuid primary key default gen_random_uuid(),
  performance_id uuid not null,
  event_id uuid not null,
  revision_number integer not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'unpublished', 'superseded')),
  base_revision_id uuid,
  event_version integer not null default 0,
  base_event_version integer not null default 0,
  expected_sibling_revisions jsonb not null default '{}'::jsonb check (jsonb_typeof(expected_sibling_revisions) = 'object'),
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  performance_snapshot jsonb not null check (jsonb_typeof(performance_snapshot) = 'object'),
  songs_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(songs_snapshot) = 'array'),
  artists_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(artists_snapshot) = 'array'),
  sources_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(sources_snapshot) = 'array'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (performance_id, revision_number),
  unique (id, performance_id),
  unique (id, event_id),
  foreign key (performance_id, event_id) references public.performances (id, event_id) on delete cascade,
  foreign key (base_revision_id, performance_id) references public.performance_revisions (id, performance_id) deferrable initially deferred,
  foreign key (event_id, event_version) references public.performance_event_versions (event_id, version) deferrable initially deferred
);

alter table public.performances
  add constraint performances_current_revision_fk
  foreign key (current_revision_id, id) references public.performance_revisions (id, performance_id)
  deferrable initially deferred;

create index performance_revisions_performance_idx on public.performance_revisions (performance_id, revision_number desc);
create index performance_revisions_event_idx on public.performance_revisions (event_id, status);

create table public.performance_revision_entries (
  id uuid not null default gen_random_uuid(),
  revision_id uuid not null references public.performance_revisions (id) on delete cascade,
  position integer not null check (position > 0),
  kind text not null check (kind in ('song', 'mc', 'se', 'interlude', 'unknown')),
  song_id uuid references public.performance_songs (id) on delete set null,
  raw_title text not null default '',
  length_variant text not null default 'unspecified' check (length_variant in ('full', 'half', 'one_chorus', 'short', 'other', 'unspecified')),
  arrangement text not null default '',
  cover_status text not null default 'unknown' check (cover_status in ('original', 'cover', 'unknown')),
  section text not null default 'main' check (section in ('main', 'encore', 'double_encore')),
  medley_group text not null default '',
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  primary key (revision_id, id),
  unique (revision_id, position)
);

create table public.performance_entry_performers (
  revision_id uuid not null,
  entry_id uuid not null,
  artist_id uuid not null references public.performance_artists (id) on delete restrict,
  role text not null default 'performer',
  primary key (revision_id, entry_id, artist_id, role),
  foreign key (revision_id, entry_id) references public.performance_revision_entries (revision_id, id) on delete cascade
);

create table public.performance_entry_members (
  revision_id uuid not null,
  entry_id uuid not null,
  member_id text not null references public.members (id) on delete restrict,
  role text not null default 'unspecified',
  participation_scope text not null default '',
  primary key (revision_id, entry_id, member_id, role),
  foreign key (revision_id, entry_id) references public.performance_revision_entries (revision_id, id) on delete cascade
);

create table public.performance_member_participation (
  revision_id uuid not null references public.performance_revisions (id) on delete cascade,
  member_id text not null references public.members (id) on delete restrict,
  announced_status text not null default 'unknown' check (announced_status in ('present', 'absent', 'partial', 'unknown')),
  actual_status text not null default 'unknown' check (actual_status in ('present', 'absent', 'partial', 'unknown')),
  stated_reason text not null default '',
  scope text not null default '',
  review_status text not null default 'reviewed' check (review_status in ('draft', 'reviewed', 'needs_review')),
  primary key (revision_id, member_id)
);

create table public.performance_sources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('tweet', 'official', 'eventernote')),
  url text not null,
  title text not null default '',
  author_member_id text references public.members (id) on delete set null,
  posted_at timestamptz,
  excerpt text,
  media_urls text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.performance_source_posts (
  post_id text primary key,
  source_id uuid not null unique references public.performance_sources (id) on delete cascade,
  member_account_id uuid not null references public.performance_member_accounts (id) on delete restrict,
  author_user_id text not null references public.performance_member_accounts (platform_user_id) on delete restrict,
  raw_text text not null default '',
  raw_payload jsonb not null default '{}'::jsonb,
  author_handle text not null default '',
  reply_to_post_id text,
  quote_post_id text,
  posted_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  content_hash text not null,
  archived_text_path text,
  check (jsonb_typeof(raw_payload) = 'object')
);

create table public.performance_source_media (
  id uuid primary key default gen_random_uuid(),
  post_id text not null references public.performance_source_posts (post_id) on delete cascade,
  media_index integer not null check (media_index >= 0),
  media_url text not null,
  content_hash text not null,
  storage_path text,
  media_type text not null default '',
  unique (post_id, media_index)
);

create table public.performance_source_documents (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null unique references public.performance_sources (id) on delete cascade,
  source_kind text not null check (source_kind in ('official', 'eventernote')),
  fetched_at timestamptz not null default now(),
  content_hash text,
  content_text text not null default '',
  media_references jsonb not null default '[]'::jsonb check (jsonb_typeof(media_references) = 'array')
);

create table public.performance_revision_sources (
  revision_id uuid not null references public.performance_revisions (id) on delete cascade,
  source_id uuid not null references public.performance_sources (id) on delete restrict,
  primary key (revision_id, source_id)
);

create table public.performance_evidence (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.performance_revisions (id) on delete cascade,
  entry_position integer,
  entry_id uuid,
  member_id text references public.members (id) on delete set null,
  source_post_id text references public.performance_source_posts (post_id) on delete restrict,
  source_document_id uuid references public.performance_source_documents (id) on delete restrict,
  field_path text not null,
  quote text not null default '',
  media_index integer check (media_index is null or media_index >= 0),
  reviewer_selection text not null default '',
  observed_at timestamptz,
  check ((source_post_id is not null) <> (source_document_id is not null)),
  check (entry_position is null or entry_position > 0),
  foreign key (revision_id, entry_id) references public.performance_revision_entries (revision_id, id) on delete cascade
);

create index performance_evidence_revision_idx on public.performance_evidence (revision_id, field_path);

create table public.performance_extractions (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid references public.performance_revisions (id) on delete set null,
  source_post_id text references public.performance_source_posts (post_id) on delete set null,
  source_document_id uuid references public.performance_source_documents (id) on delete set null,
  input_hash text not null,
  extractor_version text not null,
  transcription text not null default '',
  candidates jsonb not null default '{}'::jsonb,
  unresolved_fields jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  check ((source_post_id is not null) <> (source_document_id is not null)),
  check (jsonb_typeof(candidates) = 'object'),
  check (jsonb_typeof(unresolved_fields) = 'array')
);

create table public.performance_model_usage (
  id uuid primary key default gen_random_uuid(),
  extraction_id uuid not null references public.performance_extractions (id) on delete cascade,
  model_name text not null,
  input_tokens bigint,
  output_tokens bigint,
  image_count integer not null default 0 check (image_count >= 0),
  retry_count integer not null default 0 check (retry_count >= 0),
  created_at timestamptz not null default now(),
  check (input_tokens is null or input_tokens >= 0),
  check (output_tokens is null or output_tokens >= 0)
);

create table public.performance_fetch_runs (
  id uuid primary key default gen_random_uuid(),
  query_text text not null,
  allowlist_version text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result_count integer not null default 0 check (result_count >= 0),
  status text not null default 'running' check (status in ('running', 'complete', 'stopped', 'failed')),
  stop_reason text not null default '',
  page_cursor text,
  coverage_complete boolean not null default false,
  created_by uuid references auth.users (id) on delete set null
);

create table public.performance_fetch_requests (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.performance_fetch_runs (id) on delete cascade,
  request_number integer not null check (request_number > 0),
  cursor_in text,
  cursor_out text,
  http_status integer,
  returned_count integer not null default 0 check (returned_count >= 0),
  estimated_charge_usd numeric(12, 6) not null default 0 check (estimated_charge_usd >= 0),
  confirmed_charge_usd numeric(12, 6) check (confirmed_charge_usd is null or confirmed_charge_usd >= 0),
  reserved_charge_usd numeric(12, 6) not null default 0 check (reserved_charge_usd >= 0),
  created_at timestamptz not null default now(),
  unique (run_id, request_number),
  unique (run_id, cursor_in)
);

create table public.performance_request_posts (
  request_id uuid not null references public.performance_fetch_requests (id) on delete cascade,
  post_id text not null references public.performance_source_posts (post_id) on delete restrict,
  primary key (request_id, post_id)
);

create table public.performance_query_coverage (
  id uuid primary key default gen_random_uuid(),
  normalized_query text not null,
  utc_window tstzrange not null,
  jst_source_date date not null,
  allowlist_version text not null,
  last_cursor text,
  terminal boolean not null default false,
  fetch_run_id uuid references public.performance_fetch_runs (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (not isempty(utc_window)),
  unique (normalized_query, utc_window, allowlist_version)
);

create table public.performance_budget (
  id boolean primary key default true check (id),
  lifetime_limit_usd numeric(12, 6) not null default 0.990000 check (lifetime_limit_usd > 0 and lifetime_limit_usd < 1),
  stop_line_usd numeric(12, 6) not null default 0.900000 check (stop_line_usd > 0 and stop_line_usd < lifetime_limit_usd),
  reserved_usd numeric(12, 6) not null default 0 check (reserved_usd >= 0),
  confirmed_usd numeric(12, 6) not null default 0 check (confirmed_usd >= 0),
  check (reserved_usd + confirmed_usd <= stop_line_usd)
);

insert into public.performance_budget (id) values (true);

create table public.performance_budget_reservations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.performance_fetch_requests (id) on delete restrict,
  amount_usd numeric(12, 6) not null check (amount_usd > 0),
  status text not null default 'reserved' check (status in ('reserved', 'confirmed', 'released')),
  confirmed_amount_usd numeric(12, 6) check (confirmed_amount_usd is null or confirmed_amount_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.performance_ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  external_event_id uuid not null references public.performance_external_events (id) on delete cascade,
  event_version integer not null default 0,
  kind text not null,
  due_at_utc timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'review_needed', 'completed', 'failed', 'superseded', 'cancelled')),
  cursor_checkpoint jsonb not null default '{}'::jsonb,
  attempts integer not null default 0 check (attempts >= 0),
  lease_until timestamptz,
  last_error text not null default '',
  input_hash text,
  output_revision_id uuid references public.performance_revisions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (external_event_id, event_version, kind),
  check (jsonb_typeof(cursor_checkpoint) = 'object')
);

create table public.performance_integration_outbox (
  id uuid primary key default gen_random_uuid(),
  delivery_key text not null unique,
  destination_ref text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'delivered', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  last_response text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object')
);

create or replace function public.performance_validate_tweet_author()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account public.performance_member_accounts%rowtype;
  source_kind text;
  source_member_id text;
begin
  select * into account
  from public.performance_member_accounts
  where id = new.member_account_id
    and platform_user_id = new.author_user_id
    and verified_at is not null;

  if not found then
    raise exception 'tweet author is not a verified allowlisted member account';
  end if;

  if account.active_from is not null and new.posted_at::date < account.active_from
    or account.active_to is not null and new.posted_at::date > account.active_to then
    raise exception 'tweet timestamp is outside the verified member account period';
  end if;

  select kind, author_member_id into source_kind, source_member_id
  from public.performance_sources
  where id = new.source_id;

  if source_kind is distinct from 'tweet' or source_member_id is distinct from account.member_id then
    raise exception 'tweet source author does not match its verified member account';
  end if;

  return new;
end;
$$;

create trigger performance_validate_tweet_author
before insert or update on public.performance_source_posts
for each row execute function public.performance_validate_tweet_author();

create or replace function public.performance_sync_event_tags(p_event_id uuid, p_event_version integer, p_snapshot jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  tag_row record;
  tag_id uuid;
begin
  for tag_row in
    select 'format'::text as axis, p_snapshot->>'format' as value
    union all select 'organizer', p_snapshot->>'organizerRole'
    union all select 'access', p_snapshot->>'access'
    union all
    select 'occasion', value
    from jsonb_array_elements_text(coalesce(p_snapshot->'occasions', '[]'::jsonb)) as value
  loop
    if coalesce(tag_row.value, '') <> '' then
      insert into public.performance_tags (axis, value, normalized_value)
      values (tag_row.axis, tag_row.value, lower(btrim(tag_row.value)))
      on conflict (axis, normalized_value) do update set value = excluded.value
      returning id into tag_id;

      insert into public.performance_event_tags (event_id, event_version, tag_id)
      values (p_event_id, p_event_version, tag_id)
      on conflict do nothing;
    end if;
  end loop;
end;
$$;

create or replace function public.performance_add_evidence(
  p_revision_id uuid,
  p_evidence jsonb,
  p_entry_id uuid default null,
  p_member_id text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item jsonb;
  v_source_id uuid;
  v_post_id text;
  v_document_id uuid;
begin
  for item in select value from jsonb_array_elements(coalesce(p_evidence, '[]'::jsonb))
  loop
    v_source_id := (item->>'sourceId')::uuid;
    select p.post_id into v_post_id
    from public.performance_source_posts p
    where p.source_id = v_source_id;

    if v_post_id is null then
      select d.id into v_document_id
      from public.performance_source_documents d
      where d.source_id = v_source_id;
    else
      v_document_id := null;
    end if;

    if (v_post_id is null) = (v_document_id is null) then
      raise exception 'evidence source must resolve to exactly one tweet or source document';
    end if;

    insert into public.performance_evidence (
      revision_id, entry_id, member_id, source_post_id, source_document_id,
      field_path, quote, media_index, observed_at
    ) values (
      p_revision_id,
      p_entry_id,
      p_member_id,
      v_post_id,
      v_document_id,
      coalesce(item->>'fieldPath', ''),
      coalesce(item->>'quote', ''),
      nullif(item->>'mediaIndex', '')::integer,
      null
    );
  end loop;
end;
$$;

create or replace function public.performance_entry_evidence_json(p_revision_id uuid, p_entry_id uuid, p_member_id text default null)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'sourceId', s.id,
    'fieldPath', nullif(e.field_path, ''),
    'quote', nullif(e.quote, ''),
    'mediaIndex', e.media_index
  )) order by e.id), '[]'::jsonb)
  from public.performance_evidence e
  join public.performance_sources s
    on s.id = coalesce(
      (select p.source_id from public.performance_source_posts p where p.post_id = e.source_post_id),
      (select d.source_id from public.performance_source_documents d where d.id = e.source_document_id)
    )
  where e.revision_id = p_revision_id
    and e.entry_id is not distinct from p_entry_id
    and e.member_id is not distinct from p_member_id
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


alter table public.members enable row level security;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'performance_venues',
    'performance_member_accounts',
    'performance_events',
    'performance_event_versions',
    'performance_tags',
    'performance_event_tags',
    'performance_external_events',
    'performance_artists',
    'performance_artist_members',
    'performance_songs',
    'performance_song_aliases',
    'performance_song_credits',
    'performances',
    'performance_revisions',
    'performance_revision_entries',
    'performance_entry_performers',
    'performance_entry_members',
    'performance_member_participation',
    'performance_sources',
    'performance_source_posts',
    'performance_source_media',
    'performance_source_documents',
    'performance_revision_sources',
    'performance_evidence',
    'performance_extractions',
    'performance_model_usage',
    'performance_fetch_runs',
    'performance_fetch_requests',
    'performance_request_posts',
    'performance_query_coverage',
    'performance_budget',
    'performance_budget_reservations',
    'performance_ingestion_jobs',
    'performance_integration_outbox'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
  end loop;
end;
$$;

grant select on public.members to anon, authenticated;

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

create or replace function public.performance_clone_revision(
  p_source_revision_id uuid,
  p_event_version integer,
  p_event_snapshot jsonb,
  p_status text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  source_revision public.performance_revisions%rowtype;
  new_revision_id uuid;
  next_number integer;
begin
  select * into source_revision
  from public.performance_revisions
  where id = p_source_revision_id;

  if not found then
    raise exception 'source revision does not exist';
  end if;

  select coalesce(max(revision_number), 0) + 1 into next_number
  from public.performance_revisions
  where performance_id = source_revision.performance_id;

  insert into public.performance_revisions (
    performance_id, event_id, revision_number, status, event_version,
    base_event_version, expected_sibling_revisions, event_snapshot,
    performance_snapshot, songs_snapshot, artists_snapshot, sources_snapshot,
    created_by, published_at
  ) values (
    source_revision.performance_id,
    source_revision.event_id,
    next_number,
    p_status,
    p_event_version,
    p_event_version,
    '{}'::jsonb,
    jsonb_set(p_event_snapshot, '{version}', to_jsonb(p_event_version), true),
    source_revision.performance_snapshot,
    source_revision.songs_snapshot,
    source_revision.artists_snapshot,
    source_revision.sources_snapshot,
    auth.uid(),
    case when p_status = 'published' then now() else null end
  ) returning id into new_revision_id;

  insert into public.performance_revision_entries (
    id, revision_id, position, kind, song_id, raw_title, length_variant,
    arrangement, cover_status, section, medley_group, duration_seconds
  )
  select id, new_revision_id, position, kind, song_id, raw_title, length_variant,
    arrangement, cover_status, section, medley_group, duration_seconds
  from public.performance_revision_entries
  where revision_id = p_source_revision_id;

  insert into public.performance_entry_performers (revision_id, entry_id, artist_id, role)
  select new_revision_id, entry_id, artist_id, role
  from public.performance_entry_performers
  where revision_id = p_source_revision_id;

  insert into public.performance_entry_members (revision_id, entry_id, member_id, role, participation_scope)
  select new_revision_id, entry_id, member_id, role, participation_scope
  from public.performance_entry_members
  where revision_id = p_source_revision_id;

  insert into public.performance_member_participation (
    revision_id, member_id, announced_status, actual_status, stated_reason, scope, review_status
  )
  select new_revision_id, member_id, announced_status, actual_status, stated_reason, scope, review_status
  from public.performance_member_participation
  where revision_id = p_source_revision_id;

  insert into public.performance_revision_sources (revision_id, source_id)
  select new_revision_id, source_id
  from public.performance_revision_sources
  where revision_id = p_source_revision_id;

  insert into public.performance_evidence (
    revision_id, entry_position, entry_id, member_id, source_post_id,
    source_document_id, field_path, quote, media_index, reviewer_selection, observed_at
  )
  select
    new_revision_id, entry_position, entry_id, member_id, source_post_id,
    source_document_id, field_path, quote, media_index, reviewer_selection, observed_at
  from public.performance_evidence
  where revision_id = p_source_revision_id;

  return new_revision_id;
end;
$$;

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
      resolution_status, is_published, updated_at
    ) values (
      (item->>'id')::uuid,
      item->>'title',
      lower(btrim(item->>'title')),
      coalesce(item->>'reading', ''),
      coalesce(item->>'repertoire', 'unknown'),
      original_artist_id,
      'resolved',
      true,
      now()
    ) on conflict (id) do update set
      title = excluded.title,
      normalized_title = excluded.normalized_title,
      reading = excluded.reading,
      repertoire = excluded.repertoire,
      original_artist_id = excluded.original_artist_id,
      resolution_status = excluded.resolution_status,
      is_published = true,
      updated_at = now();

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

create or replace function public.performance_apply_event_snapshot(p_event_id uuid, p_version integer, p_snapshot jsonb, p_editor uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_venue_id uuid;
  eventernote_url text;
  official_url text;
  external_id text;
begin
  insert into public.performance_venues (name, normalized_name, region)
  values (p_snapshot->>'venueName', lower(btrim(p_snapshot->>'venueName')), coalesce(p_snapshot->>'region', ''))
  on conflict (normalized_name) do update set
    name = excluded.name,
    region = excluded.region
  returning id into v_venue_id;

  insert into public.performance_event_versions (event_id, version, snapshot, created_by)
  values (p_event_id, p_version, jsonb_set(p_snapshot, '{version}', to_jsonb(p_version), true), p_editor);

  update public.performance_events
  set venue_id = v_venue_id, current_version = p_version, updated_at = now()
  where id = p_event_id;

  perform public.performance_sync_event_tags(p_event_id, p_version, p_snapshot);

  eventernote_url := nullif(p_snapshot->>'eventernoteUrl', '');
  if eventernote_url is not null then
    external_id := substring(eventernote_url from '/events/([^/?#]+)');
    if external_id is not null then
      insert into public.performance_external_events (event_id, provider, external_id, url, match_status, match_reason)
      values (p_event_id, 'eventernote', external_id, eventernote_url, 'matched', 'Matched by reviewed publication')
      on conflict on constraint performance_external_events_provider_external_id_key do update set
        event_id = excluded.event_id,
        url = excluded.url,
        match_status = excluded.match_status,
        match_reason = excluded.match_reason;
    end if;
  end if;

  official_url := nullif(p_snapshot->>'officialUrl', '');
  if official_url is not null then
    external_id := regexp_replace(official_url, '^.*/([^/?#]+)([?#].*)?$', '\1');
    if external_id <> official_url then
      insert into public.performance_external_events (event_id, provider, external_id, url, match_status, match_reason)
      values (p_event_id, 'official', external_id, official_url, 'matched', 'Matched by reviewed publication')
      on conflict on constraint performance_external_events_provider_external_id_key do update set
        event_id = excluded.event_id,
        url = excluded.url,
        match_status = excluded.match_status,
        match_reason = excluded.match_reason;
    end if;
  end if;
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

create or replace function public.unpublish_performance(p_performance_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_performance public.performances%rowtype;
  v_revision_id uuid;
  v_record jsonb;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can unpublish performances';
  end if;

  select * into v_performance
  from public.performances
  where id = p_performance_id;

  if not found then
    raise exception 'performance does not exist';
  end if;

  perform 1 from public.performance_events where id = v_performance.event_id for update;
  perform p.id from public.performances p where p.event_id = v_performance.event_id order by p.id for update;

  select * into v_performance
  from public.performances
  where id = p_performance_id;

  v_revision_id := v_performance.current_revision_id;
  if v_revision_id is null then
    select id into v_revision_id
    from public.performance_revisions
    where performance_id = p_performance_id
    order by revision_number desc
    limit 1;

    if v_revision_id is not null then
      v_record := public.performance_build_record(v_revision_id);
      return jsonb_set(
        jsonb_set(v_record, '{status}', to_jsonb('unpublished'::text), true),
        '{revisionId}', 'null'::jsonb, true
      );
    end if;

    return jsonb_build_object(
      'id', v_performance.id,
      'eventId', v_performance.event_id,
      'label', '',
      'durationBasis', 'unknown',
      'completeness', 'unknown',
      'status', 'unpublished',
      'revisionId', null,
      'revisionNumber', v_performance.current_revision_number,
      'entries', '[]'::jsonb,
      'participation', '[]'::jsonb,
      'sourceIds', '[]'::jsonb,
      'notes', '',
      'updatedAt', v_performance.updated_at
    );
  end if;

  v_record := public.performance_build_record(v_revision_id);

  update public.performance_revisions
  set status = 'unpublished'
  where id = v_revision_id;

  update public.performances
  set current_revision_id = null,
      updated_at = now()
  where id = p_performance_id;

  return jsonb_set(
    jsonb_set(v_record, '{status}', to_jsonb('unpublished'::text), true),
    '{revisionId}', 'null'::jsonb, true
  );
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

create or replace function public.list_performance_revisions(p_performance_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'only admins can list performance revisions';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'revisionId', id,
      'performanceId', performance_id,
      'revisionNumber', revision_number,
      'status', case when status = 'superseded' then 'unpublished' else status end,
      'createdAt', created_at,
      'eventVersion', event_version
    ) order by revision_number desc)
    from public.performance_revisions
    where performance_id = p_performance_id
  ), '[]'::jsonb);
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
      ) order by s.normalized_title, s.id)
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

create or replace function public.get_performance_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.performance_catalog_json(false)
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
  return public.performance_catalog_json(true);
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
revoke all on function public.performance_validate_tweet_author() from public, anon, authenticated;
revoke all on function public.performance_sync_event_tags(uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.performance_add_evidence(uuid, jsonb, uuid, text) from public, anon, authenticated;
revoke all on function public.performance_entry_evidence_json(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.performance_build_record(uuid) from public, anon, authenticated;
revoke all on function public.performance_clone_revision(uuid, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.performance_apply_catalog_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.performance_apply_event_snapshot(uuid, integer, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.performance_catalog_json(boolean) from public, anon, authenticated;
revoke all on function public.save_performance_draft(jsonb, uuid) from public, anon;
revoke all on function public.publish_performance_revision(uuid) from public, anon;
revoke all on function public.unpublish_performance(uuid) from public, anon;
revoke all on function public.restore_performance_revision(uuid) from public, anon;
revoke all on function public.list_performance_revisions(uuid) from public, anon;
revoke all on function public.get_performance_catalog() from public;
revoke all on function public.get_performance_admin_catalog() from public, anon;
revoke all on function public.get_performance_ingest_inbox() from public, anon;

grant execute on function public.get_performance_catalog() to anon, authenticated;
grant execute on function public.get_performance_admin_catalog() to authenticated;
grant execute on function public.get_performance_ingest_inbox() to authenticated;
grant execute on function public.save_performance_draft(jsonb, uuid) to authenticated;
grant execute on function public.publish_performance_revision(uuid) to authenticated;
grant execute on function public.unpublish_performance(uuid) to authenticated;
grant execute on function public.restore_performance_revision(uuid) to authenticated;
grant execute on function public.list_performance_revisions(uuid) to authenticated;
