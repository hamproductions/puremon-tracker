# Hosting and releases

The live site runs on Netlify: prerendered files, page rendering, `/api/*`, image delivery and the hourly
setlist update. All data and images are in the Supabase Postgres database. Supabase login, storage and API are
no longer used. The history and the paused move to another database are in [supabase-exit.md](supabase-exit.md).

The functions run in Ohio (`us-east-2`) and the database in Tokyo, so a request that misses the cache pays for
several round trips: about 0.6 s for `/api/me`.

## Environment variables

These are set for the Netlify site:

- `DATABASE_URL`: pooled connection string with `sslmode`. The Supabase pooler uses a private
  certificate authority, so it needs `?uselibpqcompat=true&sslmode=require`. Use
  `?sslmode=verify-full` for a server with a public certificate.
- `BETTER_AUTH_URL`: `https://purelymonster-bromide.netlify.app`
- `BETTER_AUTH_SECRET`: 32 or more random bytes. Changing it signs everyone out.
- `X_CLIENT_ID`, `X_CLIENT_SECRET`: the X app for login.
- `PUBLIC_ENV__API_BASE`: `/api`. Without it the build runs in local-first mode.
- `PERFORMANCE_AUTOMATION_EMAIL`: the account the hourly update works as.
- `PERFORMANCE_AUTO_PUBLISH`: `true` lets the hourly update publish setlists that it reads without an open
  point. Not set means off: every setlist stays a draft until the owner publishes it.
- `PERFORMANCE_UPDATE_SECRET`: protects the update and `clear-cache` functions.
- `PUBLIC_ENV__ADMIN_HANDLES`: X handles that see the admin menu.
- `API_READ_ONLY`: `true` pauses every write, including login and the hourly automation.

Functions read these values when they are uploaded, and the release script skips unchanged functions. After
changing a variable, release with a new `DEPLOY_STAMP`.

## Release

A release publishes to the live site at once and needs the owner's approval. Commit first, because the release
takes its title from the last commit.

```sh
PUBLIC_ENV__API_BASE=/api bun run build
DEPLOY_STAMP=$(date +%s) node scripts/build-netlify.mjs
python3 scripts/deploy-netlify.py
```

`PUBLIC_ENV__API_BASE` is read by the build on this machine, not by Netlify. A plain `bun run build` produces a
site without login. The build also reads `PUBLIC_ENV__ADMIN_HANDLES` from the ignored `.env`; a build in another
worktree without that file loses the admin menu. The upload takes 4 to 7 minutes when pages changed, and about a
minute when only functions changed. The GitHub workflow "Deploy to Netlify" stays disabled: it would publish the
pages without functions. Pushing to `main` therefore does not release anything.

Check after every release:

- The login button is there.
- `/performances`, one setlist, one song and `/stats` open without browser errors.
- A second request for the same page reports `hit` in `Cache-Status`.
- A shared link opens: `/performances?utm_source=x` must return 200, not a redirect.

To roll back, restore an earlier deploy in Netlify. It takes effect within seconds.

## Page cache

Public pages and public data are rendered once and kept in Netlify's cache until something changes
(`server/cache.mjs`). Each response carries a tag, and a save in the admin clears the tags it affects:

| Tag        | Responses                                                          | Cleared by                                                   |
| ---------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `setlists` | `/performances`, `/songs`, `/stats`, their data and preview images | publish, unpublish, restore, member edits, automatic publish |
| `events`   | `/performances`, event pages, `/api/events/<year>`                 | the daily search, when an event is new or has changed        |
| `upcoming` | coming and recent dates                                            | the above, draft saves, automation jobs, every hourly update |
| `bromides` | `/api/catalog`                                                     | collection, member and image edits                           |

- **New admin actions:** if one changes public data, add its tags to `clears` or `RPC_CLEARS` in
  `server/api.mjs`. Otherwise visitors see old data for up to a day.
- **Direct database changes** do not clear the cache. Release again, or send the tags to
  `/.netlify/functions/clear-cache` with `PERFORMANCE_UPDATE_SECRET` as the bearer token and
  `{"tags":["setlists"]}` as the body. The admin and the hourly update call this function too, because
  the background update function could not clear the cache itself.
- **New page parameters:** add them to `SEARCH_KEYS` in `src/features/performances/searchState.ts`, or the
  server ignores them. On song and setlist pages it ignores all of them; the browser applies them after
  loading. Netlify caches every query string of a rewritten page separately and ignores
  `Netlify-Vary` there, so the page function answers ignored parameters with the cached copy of the clean URL.
- **Do not redirect** to a URL without a query. Netlify adds the original query again, which loops.

## Database transfer

The usage chart in the Supabase dashboard adds up every project of the account unless one is selected, so check the
query counters below before blaming a project.

The Supabase free plan includes 5 GB of outgoing transfer a month, and pooler traffic counts. The plan and the
billed usage of this project are visible only in the Supabase dashboard. Postgres sends results uncompressed, so
the setlist catalog costs about 0.93 MB per read. For this reason `server/catalog.mjs` keeps the last catalog in
memory and receives it again only when its checksum changes. A new function instance first takes the copy in
Netlify's cache (`/performances/catalog.json`) and Postgres confirms its checksum, so it costs a full read only
when that copy is missing or outdated. Load the catalog only through that function.

`public/robots.txt` keeps crawlers away from the filter addresses of the setlist, song and stats pages, because
every combination is rendered as a page of its own. Collections stay open to them: their addresses use `?c=`.

On 2026-12-23 and 24, before the cache above, the page function read the catalog about 33,000 times in 15 hours.
The caller of that burst is unknown. On 2026-12-25 it was Google's crawler `GoogleOther`: 894 of 1,033 page
function runs in one hour, 94% of them addresses with `?from=…&entry=…`. A song page passed both parameters on to
its setlists, so every setlist existed once per song entry. Links to setlists now carry filters only.

To measure traffic, run the Supabase CLI from an empty folder, because CLI 3.8 rejects the `inbucket` key in
`supabase/config.toml`:

- Catalog reads: `supabase db query --remote=<project ref> --read-only "<sql>"` on
  `extensions.pg_stat_statements`. `select md5(public.get_performance_catalog()%` counts the cheap checks,
  `select public.get_performance_catalog()::text%` the full reads of about 0.93 MB each. Compare two readings.
- Calls to the old Supabase API: `supabase logs --remote=<project ref> --since 24h --sql "<sql>"`. The dialect is
  ClickHouse, the table is `logs` with `source = 'edge_logs'`, and one query covers at most 24 hours.

Netlify's function log API returned empty messages for these functions, so let a function report failures in its
response. It still shows how often a function ran:
`https://analytics.services.netlify.com/v2/sites/<site id>/function_logs/ssr?from=<ms>&to=<ms>` returns at most 100
entries, so ask for windows of two minutes.

To see who visits, ask `POST https://api.netlify.com/api/v1/sites/<site id>/observability/query/{counts,topk,lists,timeseries}`
with `Accept: application/json`. It names user agents, addresses and countries, but only for the last hour. The free
Netlify plan includes 125,000 function runs a month; 42,603 were used by 2026-12-25.

## Backups

Supabase listed no backups for this project on 2026-12-24, and point-in-time recovery is off. The only copy is a
manual one from that day, outside the repository because it contains user data. `supabase db dump` downloads a
Docker image of several GB on first use, so check the free disk space first.

## Events without a setlist

The site shows events from 2025-10-17 on, the day of its first setlist. That day is set in `group_events_start()`
(migration 0026); older rows stay in
the table, but not in the list, the counts, the search or on a page. Only Home would still count a visitor's mark on
such a row among the dates without a setlist; on 2026-12-30 there was none. To show older events again, change the day
in that function, or run `supabase/rollback/0025_group_events_start.sql` for all of them, and clear the cache tags `events`, `setlists` and `upcoming`.

`public.group_events` (migration 0024) holds every date of the group that Eventernote or the official schedule shows:
lives, cheki events, talks, radio and so on. The pages show only those that have no published setlist, so a live is
never listed twice. When a live gets its setlist, it keeps its ID, its address and the visitors' marks.

- **Updates:** the step that looks for new lives once a day also reads the official schedule. New events come in, moved
  and cancelled ones change, and coming ones that neither source lists any more get the status `removed`. If a page
  cannot be read, the run is `partial` and the next hourly run tries again.
- **Kinds:** `scripts/performances/events/kind.mjs` takes the kind from the title, the category of the official schedule
  or the announcement. Without a clear word it stays `event` (イベント). Exceptions checked by hand are in
  `data/performances/event-reviews.json`.
- **No setlist search:** kinds with `live: false` in `kinds.mjs` get no automation job. Release events and unclear ones
  keep theirs, because the group may sing there.
- **Transfer:** the list brings the present year and the few older events that are neither lives nor broadcasts. An older
  year comes from `/api/events/<year>` when somebody opens it, and a search asks once for `/api/events/all`.

To fill the table again from the sources, collect and import. The import only reports until `--apply` is given, and a
second run changes nothing:

```sh
node scripts/performances/events/collect.mjs --cache <folder>
node scripts/performances/events/import.mjs --live-database <target> --plan <file>
node scripts/performances/events/import.mjs --live-database <target> --apply
```

The folder needs `live-catalog.json`, a copy of `/api/rpc/get_performance_catalog`. To take the feature back, restore a
release from before it, then run `supabase/rollback/0024_group_events.sql`.

## Setlists without a review

With `PERFORMANCE_AUTO_PUBLISH=true` the hourly update publishes a draft itself when `autoPublishBlockers` in
`scripts/performances/auto-publish.mjs` finds nothing: every line is a known original or MC, no picture, one block,
the live is matched, its start time is known and it was not moved, the event page was read without warnings, attendance is clear, and there is one setlist post.
Attendance is not clear when the recap speaks of an absence and not every member named there was read as absent.
If no title fits, the part of the recap's first line before the first `〜` is enough, provided that exactly one live of
that day has it in its title and the recap names the hall.
A setlist is matched only to a live whose title fits and that had begun before both the setlist and the post it
answers, on the same or the day before in Japan. If several lives of the last three days fit, those that already have
another setlist online are left out, and the one that is left has to be the latest of them and over (without an end time
on Eventernote: three hours after the start). When more than one is still open, or the songs are the same again, the
post waits in the admin.
The note `自動公開したセットリストです。` marks the record. Pages show 自動読み取り until the owner taps このままでOK or
publishes an edit, or an update sees another member post with the same songs. Updates load posts only while
another live is due, so such a post can go unseen. 公開をやめる in the admin takes the setlist back, and the update
does not publish that live again. No migration is needed.

## Provider budget

Paid collection requests run only against the database named in `data/performances/provider-budget.json`.
It is `null` because TwitterAPI.io closed on 2026-12-19. To use a paid provider again, set it to the
`user@host:port/database` name that the refused request prints.

## Local development

Point `DATABASE_URL` at an empty local Postgres database, then apply `db/bootstrap.sql` and every file in
`supabase/migrations/` in order. With `PUBLIC_ENV__API_BASE=/api`, `bun run dev` serves the API too.
`bun test server` runs the login, permission, cache and image tests on an in-process Postgres.

To look at pages with real content and no database, run `node scripts/preview.mjs` and open
`http://127.0.0.1:4330` (`PORT` changes it). It reads the live catalog, images and setlists, and keeps a fake
account in memory, so nothing is written to the live site. Set its state with a request to `/api/preview`:

| Parameter                         | Effect                                                                  |
| --------------------------------- | ----------------------------------------------------------------------- |
| `user=fan`, `user=admin`, `user=` | logged in, admin, logged out                                            |
| `delay=600`                       | every personal request takes that many milliseconds                     |
| `fail=1`                          | the next save fails                                                     |
| `reset=1`, `reset=empty`          | sample cards or none; clears oshi, view settings and the list of writes |

The answer contains the saved cards and all writes. Test taps with `delay=600`, because a fast local server hides
the races that the live site has.
