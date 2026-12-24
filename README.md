# ピュアモン ブロマイド管理 / Purely Monster Bromide Tracker

A bromide (ブロマイド) collection tracker for the idol group **ピュアリーモンスター (Purely Monster)**.
Admins define the collection catalog, users mark owned bromides, and logged-in users contribute
missing images for admin approval. Japanese UI, with Postgres as the production source of truth for
catalog, image submissions, and authenticated ownership persistence.

## Features

- **コレクション** — browse bromide collections; per-collection grid (7 members × No., or flat 集合).
  Tap a tile to record ownership.
- **マイコレ・不足** — aggregate dashboard: completion %, missing (不足) and duplicate (ダブり) lists,
  per-member completion, and a share-ready poster export (PNG).
- **譲渡** — generates idiomatic 譲/求 trade text from your duplicates + missing, with copy & X-share,
  conditions (郵送/手渡し, 〆切, 連絡先), preset formats, and saved drafts (マイ募集).
- **画像投稿** — logged-in users can contribute missing bromide images; submissions go to admin approval.
- **管理** — admins create collections, register bromide images, and approve submissions.
- X-authenticated ownership, selected oshi, and collection view preference sync; localStorage
  is only the logged-out ownership fallback.

## Stack

Vite · Vike (SSG/SSR) · React 19 · Panda CSS · Park UI (Ark UI) · Postgres and Better Auth (optional) · Bun.

## Develop

```bash
bun install
bun run dev          # http://localhost:3000
```

Other scripts: `bun run type-check`, `bun run lint` / `bun run fix`, `bun run build` (prerenders all
routes to `dist/client/`), `bun run preview`, `bun test`.

## Deploy

`bun run build` outputs a fully static site to `dist/client/` — host it anywhere (Vercel/Netlify
static, GitHub Pages, Cloudflare Pages). For a subpath (e.g. GitHub Pages) set
`PUBLIC_ENV__BASE_URL=/puremon-tracker/` before building.

The live site also has login, an API and page rendering. Release it only as described in
[`docs/hosting.md`](docs/hosting.md).

## Backend (for production: server-defined catalog and login)

The app runs with no backend (bundled seed + localStorage). In production the browser calls `/api/*`,
which reads and writes Postgres. Collections are defined on the server, so an admin edits them once and
every visitor sees them.

1. Prepare an empty Postgres database: run `db/bootstrap.sql`, then every file in
   `supabase/migrations/` in order.
2. Create an X app and add `<site>/api/auth/callback/twitter` as its callback URL.
3. Set the environment variables listed in [`docs/hosting.md`](docs/hosting.md).
4. Sign in once, then make yourself admin:
   `update public.profiles set is_admin = true where handle = 'yourhandle';`

Row-level security and SQL functions enforce every permission. The API runs each request as `anon` or
`authenticated` with the caller's user ID, and never exposes the login tables. Anonymous ticks stay in
localStorage until login, then the server state takes priority.

`bun test server` checks login, permissions, uploads and account data against an in-process Postgres.
The move away from Supabase is described in [`docs/supabase-exit.md`](docs/supabase-exit.md).

## Data model

Catalog source order: **the API when configured, otherwise bundled seed**
(`src/data/catalog.ts`). Members + collections live in the `members`/`collections` tables; bromides are
generated client-side from each collection's params (`member_grid` = members × numbers × sizes, `mixed` =
an explicit per-item tagged list, `flat` = numbers only), and approved images come from `bromide_images`.
Authenticated ownership lives in `public.ownership`, selected oshi in `public.oshi`, and collection view
preferences in `public.user_preferences`. Logged-out ownership and trade drafts use `localStorage`
(`src/data/store.ts`). Bromide IDs are stable:
`"<collectionId>:<memberId>:<size>:<no>"` (size/member segments omitted when absent; group items use
`flat`).

---

Unofficial fan tool. Not affiliated with Stand-Up! Records or Purely Monster.
