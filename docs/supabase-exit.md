# Leaving Supabase

The app reaches its data only through `/api/*` (`server/`, `netlify/functions/api.mjs`). Any Postgres
database works behind `DATABASE_URL`. Row-level security and the existing SQL functions still decide
who may do what: the API sets the role and user ID for each transaction.

| Before | After |
|---|---|
| supabase-js in the browser | `src/lib/api.ts` and `/api/*` |
| Supabase Auth | Better Auth, X only, tables `auth_*`, same user IDs |
| `bromides` storage bucket | `bromide_files` table, served from `/images/bromides/*` |
| Service role key and password login | `DATABASE_URL` and the account named by `PERFORMANCE_AUTOMATION_EMAIL` |

Stage 1 is live. Stages 2 and 3 are on hold: on 2026-12-24 the owner decided to keep Supabase as the database
for now. Do not start them, and do not delete the Supabase project, without a new decision.

Images are in Postgres because there are 58 of them (5.3 MB in December 2026) and they then move with
the database. Revisit this if the table approaches the storage limit of the database plan.

## Environment variables

Set these for the Netlify site before the first deploy:

- `DATABASE_URL`: pooled connection string with `sslmode`. The Supabase pooler uses a private
  certificate authority, so it needs `?uselibpqcompat=true&sslmode=require`. Use
  `?sslmode=verify-full` for the self-hosted server.
- `BETTER_AUTH_URL`: `https://purelymonster-bromide.netlify.app`
- `BETTER_AUTH_SECRET`: 32 or more random bytes. Changing it signs everyone out.
- `X_CLIENT_ID`, `X_CLIENT_SECRET`: the X app that Supabase Auth uses today.
- `PUBLIC_ENV__API_BASE`: `/api`. Without it the build runs in local-first mode.
- `PERFORMANCE_AUTOMATION_EMAIL`, `PERFORMANCE_UPDATE_SECRET`, `PUBLIC_ENV__ADMIN_HANDLES`: unchanged.
- `API_READ_ONLY`: `true` pauses every write, including login and the hourly automation.

Functions read these values when they are uploaded, and the release script skips unchanged functions. After
changing a variable, release with a new `DEPLOY_STAMP`. `PUBLIC_ENV__API_BASE` is read by the build on this
machine, not by Netlify, so pass it explicitly. One release is:

```sh
PUBLIC_ENV__API_BASE=/api bun run build
DEPLOY_STAMP=$(date +%s) node scripts/build-netlify.mjs
python3 scripts/deploy-netlify.py
```

The site must show the login button afterwards. If it does not, the build ran without the API.

## Stage 1: new code on the current database

Released on 2026-12-24 and confirmed with a real X login.

1. Back up. A database dump does not contain storage files, so step 6 is their copy.
   Keep the files outside the repository: they contain user data. `supabase db dump` downloads a Docker
   image of several GB on first use, so check the free disk space. Run it from an empty folder: CLI 3.8
   rejects the `inbucket` key in `supabase/config.toml`.

   ```sh
   supabase db dump --remote="$SOURCE_DATABASE_URL" -f roles.sql --role-only
   supabase db dump --remote="$SOURCE_DATABASE_URL" -f schema.sql
   supabase db dump --remote="$SOURCE_DATABASE_URL" -f data.sql --use-copy --data-only
   ```

2. In the X developer portal, add
   `https://purelymonster-bromide.netlify.app/api/auth/callback/twitter` as a callback URL. Keep the
   Supabase callback until stage 3.
3. Apply `supabase/migrations/0023_app_identity.sql`. It runs in one transaction; if a sign-up interrupts
   it, nothing changes and it can be applied again. The old site keeps working on it. It copies the
   users, so read its result: `select public.import_supabase_users();` returns `users`, `accounts`,
   `duplicateXAccounts` and `claimedByOtherUsers`. `claimedByOtherUsers` must be 0. A duplicate X
   account keeps the login of its most recently used user. Check that the automation account is found:
   `select id from public.auth_users where email = '<PERFORMANCE_AUTOMATION_EMAIL>'` returns one row.
   Never use `supabase db push` here. The database has no migration history, so it would replay all
   migrations from 0001. `supabase db query` accepts one statement per call, so replace the outer
   `begin;` and `commit;` with a `do` block that passes the rest of the file to `execute`.
4. Refresh `public/performances/catalog.json` from
   `https://purelymonster-bromide.netlify.app/performances/catalog.json`.
5. Release with the three commands above.
6. Copy the images. The first command only reads. The second stores the files, checks their hashes and
   rewrites the links once every required file has arrived. Both can be repeated and need
   `DATABASE_URL` in the environment.

   ```sh
   node scripts/migrate/copy-images.mjs --live-database '<user@host:port/database>'
   node scripts/migrate/copy-images.mjs --live-database '<user@host:port/database>' --apply
   ```

7. Check the live site: X login keeps the same collection, an image loads from `/images/bromides/`,
   an admin can save a draft, and the next hourly run finishes.

Everyone signs in once more.

Rolling back means publishing the previous Netlify deploy. It works on the same database, with two
exceptions: images uploaded or rewritten after step 5 need the new site, and people whose first login was
on the new site have no Supabase user. Supabase would give them a new, empty account. List them first:
`select id, handle from public.auth_users where id not in (select id from auth.users)`.

## Transfer from Supabase

The free plan includes 5 GB of outgoing transfer a month, and pooler traffic counts. Postgres sends results
uncompressed, so the setlist catalog costs about 0.93 MB per read (0.18 MB through the old API). For this
reason `server/catalog.mjs` keeps the last catalog in memory and receives it again only when its checksum
changes. Load the catalog only through that function.

On 2026-12-23 and 24 the page function read the catalog about 33,000 times in 15 hours, all from Netlify's
servers. Which visitor or crawler caused it is unknown. Pages were cached for only 60 seconds then.

Public pages and public data are now rendered once and kept in Netlify's cache until something changes
(`server/cache.mjs`). Each response carries a tag, and a save in the admin clears the tags it affects:

| Tag | Responses | Cleared by |
|---|---|---|
| `setlists` | `/performances`, `/songs`, `/stats`, their data and preview images | publish, unpublish, restore, member edits |
| `upcoming` | list of upcoming lives | the above, draft saves, automation jobs, every hourly update |
| `bromides` | `/api/catalog` | collection, member and image edits |

A release clears everything. Changing the database directly does not clear the cache: the site then shows the
old data for up to a day, plus one more visit. Send the affected tags to `/.netlify/functions/clear-cache`, with
`PERFORMANCE_UPDATE_SECRET` as the bearer token and `{"tags":["setlists"]}` as the body. The admin and the
hourly update use the same function, because only a function called over HTTP receives Netlify's purge token.

Netlify caches every query string of a rewritten page separately and ignores `Netlify-Vary` there. The page
function therefore answers a URL with unknown parameters with the cached copy of the clean URL. Do not redirect
instead: Netlify adds the original query to a redirect without one, which loops. Add a new page parameter to `SEARCH_KEYS` in
`src/features/performances/searchState.ts`, or the server ignores it.

## Stage 2: move the database (on hold)

1. Create an empty Postgres 17 database on the self-hosted server. It must accept TLS connections with a
   certificate that `sslmode=verify-full` can check, and allow only the application role from outside.
   Set up a daily `pg_dump` to another machine and restore one copy before continuing. The distance to
   the API decides the speed: every request makes several round trips to the database.
2. Turn off the Data API in the Supabase dashboard, so tabs that still run the old site cannot write.
   Then finish what they left behind: run `copy-images.mjs --apply` again, and
   `select public.import_supabase_users();`. The database copy refuses to start if either is incomplete.
3. Set `API_READ_ONLY=true` and release. Confirm that writes stop: this must print 503, not 401.

   ```sh
   node -e "fetch('https://purelymonster-bromide.netlify.app/api/me/oshi/x',{method:'PUT',headers:{Origin:'https://purelymonster-bromide.netlify.app'}}).then(r=>console.log(r.status))"
   ```

   Then wait until no automation run is active: `select value from public.performance_automation_state
   where key = 'tick_lock'` returns `{}` or a `leaseUntil` in the past.
4. Copy with direct, unpooled connection strings. The script refuses a target that already has tables,
   stops if the live structure differs from the migrations, and commits only when every table has the
   same row count and hash.

   ```sh
   SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... \
     node scripts/migrate/copy-database.mjs --target '<user@host:port/database>'
   ```

   If it fails, create a new empty database and run it again.
5. Set `DATABASE_URL` to the new pooled string, remove `API_READ_ONLY`, and release.
6. Repeat the checks from stage 1, step 7.

Until step 5, rolling back means restoring the old `DATABASE_URL`. After step 5 new writes exist only in
the new database, so going back would lose them.

## Stage 3: remove the leftovers (on hold)

Do this only after the new database has run without problems for a while:

- Delete the Supabase project and its X callback URL. This is irreversible.
- Delete `server/supabaseImport.mjs`, its use in `netlify/functions/api.mjs`, the Supabase branch of
  `imagePath` in `server/images.mjs`, `scripts/migrate/`, and the `SUPABASE_*` and
  `PUBLIC_ENV__SUPABASE_*` variables.

## Provider budget

Paid collection requests run only against the database named in `data/performances/provider-budget.json`.
It is `null` because TwitterAPI.io closed on 2026-12-19. To use a paid provider again, set it to the
`user@host:port/database` name that the refused request prints.

## Local development

Point `DATABASE_URL` at an empty local Postgres database, then apply `db/bootstrap.sql` and every file in
`supabase/migrations/` in order. With `PUBLIC_ENV__API_BASE=/api`, `bun run dev` serves the API too.
`bun test server` runs the login, permission and image tests on an in-process Postgres.
