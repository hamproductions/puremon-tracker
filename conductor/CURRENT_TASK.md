# Current task

## Leaving Supabase — 2026-12-24 (stage 1 released and confirmed; database stays on Supabase for now)
- Requested: plan, build and start a clean exit from Supabase. Runbook and decisions: docs/supabase-exit.md.
- Built: `/api/*` function over Postgres with the existing row-level security, Better Auth with X login and unchanged user IDs, images in `bromide_files`, scripts on `DATABASE_URL`, migration 0023, scripts/migrate/{copy-images,copy-database}.mjs. supabase-js removed. Two review rounds: 10 + 7 findings, all fixed. 89/89 tests, types and lint pass.
- Stage 1 with owner approval: Netlify variables set, live database backed up outside the repository (86 tables, 34,527 rows), migration 0023 applied, Netlify deploy 6b2cec09fd0a65d8ac534d0b published 10:01:43Z, 58 images copied and 64 links rewritten. Rollback deploy: 6b2a418f1ced224fbfd70624, with the exceptions in the runbook.
- Verified live: 9/9 users keep their IDs, 5/5 X logins imported, 791 ownership rows unchanged, 58/58 images match their stored hash, logged-out and cross-origin writes refused, automation run 04ceb26d completed. The owner's real X login landed on the existing admin account with 241 ownership rows; no X tokens stored.
- Known cost of stage 1: functions run in us-east-2 and the database in Tokyo. /api/me takes about 0.6 s and /api/catalog 2.3 to 4.8 s.
- Decision 2026-12-24: keep Supabase as the database for now. Stages 2 and 3 are on hold. If they resume, the target is a self-hosted Postgres 17; `db.ham-san.net` was a candidate, not checked.
- Account check: three projects remain. PuremonBromide 39 MB database + 6 MB files, OshiDiary 17 MB + 240 MB files, RenbanCheck paused. Plan and billed usage are visible only in the dashboard.
- Found: the page function read the setlist catalog about 33,000 times between Dec 23 14:00Z and Dec 24 05:00Z; the caller is unknown. Stage 1 had made each read about 5 times larger. Released the same evening: the catalog is transferred only when its checksum changes, and public pages and data stay in Netlify's cache until a save clears their tag (docs/supabase-exit.md, "Transfer from Supabase").
- Verified live: 196/196 setlist and song pages open; on the second visit 196/196 came from the cache without a database read; the clear-cache function and an update run cleared their tags. Not verified: clearing after a real publish in the admin.
- Netlify release 6b2d2b8b968c8ef465270e79 sent links with unknown parameters into a redirect loop for a few minutes (from 14:26:58Z); it was rolled back and corrected in 5ba2749.
- Local commits are not pushed; this account cannot run git push. `.env.example` still lists the old variables (file access denied here).
- Known, not from this work: the setlist editor cannot save a dated catalog song added by hand (`referencedSourceIds` omits releaseEvidence sources).

## Public page rebuild — 2026-12-24 (released with owner approval)
- Requested: audit the UI against the original requirements and revamp the site. Requirements read: README at 7821bfa, performance-architecture-draft.md, June audits, AGENTS.md. Three Home directions were drawn (date rail, personal notes, setlist poster); the date rail was built because the owner asked to continue without stopping.
- Decision → problem → evidence → expected benefit:
  - Next live opens Home and one date column leads every live row → no focal point, dates repeated as text → captures of 11 routes; RA Guide and DICE lead with date and event (https://uizze.com/apps/d79ceb58-fd17-4fbe-9909-68427c10b7e1, https://uizze.com/apps/7b5039d3-9acf-47e3-bf27-6aae14092893) → faster scanning (hypothesis).
  - Months after the latest two are folded → 22,934 px phone list → about 3,300 px; month links, shared links and returning visits open them.
  - Panels fill the phone width without borders → identical boxed cards on every page → wider text column.
  - Main blue #0b63b8 (dark #7cbcff) → white on #0090ff measured 3.26:1 → 6.02:1.
  - Loading and failure states on collections, trade and Home → pages claimed "not found", "0/0" and "no duplicates" while loading.
  - /trade is linked from the collection list and every collection → no page linked to it.
  - The live/songs/stats tab strip is gone on phones → it repeated the bottom bar; 統計 is linked from the live and song lists and the menu.
- UIZZE's free catalogue only served app covers, not individual screens.
- Two independent reviews: 11 + 10 findings, all fixed and re-measured (0/121 covered titles at 320, 390, 768, 1280 px). 89/89 tests, types, lint and build pass; 12 routes without browser errors.
- First release 6b2d28e02a8cefd7f461b8e8 (14:19:23Z); current release 6b2d2df3802f92ce77bde3e0 (14:40:46Z, c52a54c), ten live pages without browser errors. Rollback to the old design: 6b2cec09fd0a65d8ac534d0b.
- Not verified: saving with a real account, image upload and setlist publishing in the new design.

## Reasons to come back: attendance record, live Home, mobile tab bar — 2026-12-22 (deployed, verified)
- Requested: make the public site good enough that fans want to use it and keep reusing it. Routing: ask-matt, idea → implement in this session.
- Decisions: Home previously showed bromides only, while about ten setlists a month are the content that changes → Home now opens with the latest setlists, shows added since the last visit, attendance progress and the next lives; every earlier Home section is kept. The site knew the group's history but nothing personal → 行った/行く marks on lives feed /attendance (songs heard, songs not yet heard, X post, image). Primary routes were behind a drawer → bottom tab bar below lg; the drawer still lists every route.
- Storage: logged out in localStorage `puremon:attendance`; logged in one `user_preferences` row per live, key `attended:<performanceId>`. Local marks move to the account at login. No new table.
- Migration 0022 adds anon-readable `get_upcoming_performances`: title, date, venue, start time and Eventernote URL of queued, never-published lives. Without it the 次のライブ section is hidden and everything else works. The performance ID is stable from draft to publication, so 行く becomes 行った when the setlist is published.
- Repertoire total = original songs that appear in published setlists; covers are excluded. Counts are lives, not repeats within a live.
- Marks made without a connection stay in localStorage and upload on reconnect; writes are serialized so a fast on/off ends in the last state. Cancelled or postponed drafts are hidden from upcoming lives; dates come from the Eventernote snapshot, which is fresher than an untouched draft.
- Verification: throwaway Postgres+PostgREST with all 22 migrations, login sync, row-level security, offline, query-missing fallback, both themes, 320 to 1440 px. 64/64 tests, 400 pages built. Two independent review rounds: 11 + 2 findings, fixed except draft-edited titles/dates in the upcoming list, kept on Eventernote data by decision.
- Released with owner approval: migrations 0021 and 0022 applied to production, Netlify deploys 6b2a3fd91f089ff3ff13d41e (09:20:35Z) and 6b2a418f1ced224fbfd70624 (09:24:00Z, page caching); rollback 6b28bbfd627c8bb1abaf752e, main pushed. GitHub workflow Deploy to Netlify is disabled because it would publish static files without functions; release with scripts/deploy-netlify.py.
- /performances, /songs and /stats are cached at the CDN for 60 s with background refresh (netlify/functions/ssr.mjs, GET 200 only). Measured from this Mac: 3.1-5.8 s before, about 1.1-1.3 s from cache. The browser still refetches data older than 30 s.
- Production check, logged out: Home, upcoming lives, marking, /attendance and the list work with no page errors; the update function rejects unauthenticated calls (403). Account sync was verified on the test database only.
- Skipped gate: UIZZE free search returned no results for four queries. antislop mode: during (global preference).

## Back office + public UI consistency, automation repair — 2026-12-22 (deployed; first scheduled run not yet observed)
- Requested: tidy back office UI inconsistencies, repair the updating flow/schedule/automation; then extend the same pass to the public pages. Preserve every existing control and datum.
- Automation findings (production, read-only): 16/16 setlists were posted the same night, first check ran 07:00 next day, misses waited 24h/72h then dead-ended; 96 failed runs Dec 19-21 were invisible in the admin.
- Automation change: first check at event end; misses retry hourly for 14h, then 6-hourly to 72h, then review_needed. One failing account or post no longer aborts a run. Migration 0021 adds admin-only status and retry/dismiss RPCs; netlify/functions/request-performance-update.mjs lets an admin trigger a run.
- Editor: split into admin/editor/*; tabs; one-click save+publish; automation review notes are stripped from public notes on publish; unpublished shows can be saved again (expected revision is null); citations sharing one source are edited independently.
- Release: see the deployment line in the section above.
- Verification: throwaway Postgres+PostgREST with all 21 migrations, real function handlers, live Eventernote/FxTwitter reads. No production writes.
- Public pages: one page heading, full container width, shared FilterChip/Disclosure/LabeledField, plain accent links, green and amber palettes registered so existing badges render. No route, filter or datum removed.
- Independent review round 1: 8 findings, all confirmed and fixed; risky ones reproduced in the running app. 61/61 tests, build 399 pages, 5 functions bundled.
- Existing production records: 7 published shows carry automation text in the notes field; not rendered publicly, not changed.
- Skipped gates: UIZZE lookup and antislop mode (network/config access denied on this account).

## Production data fixes — 2026-12-21 (published, verified)
- Owner approved this turn: Nov22 absence, guest artist credits, costume citations via normal save_performance_draft + publish_performance_revision. No deploy/commit/push.
- Published: 8853bd59 rev4 rina absent scope=event (source 5113ccdc quote 「りなちゃんおやすみの6人でのパフォーマンスでしたが」); d55d6fa5 rev16 5 songs → guest ルミナスウィッチーズ be7cf991; 6122db61 rev15 6 songs → new guest artist 前橋ウィッチーズ cfd884f2 (MATSURI day PARTY!! left uncredited per review); a9a73f99 rev10, 7503f2ef rev11 costume evidence moved to own-photo sources 54a37081/8d0d41fa (old evidence cited a photo labeled for another event).
- Correction: production already had mediaIndex 0 on all 5 costume citations; only 2 were wrong-photo. Production sources immutable (on conflict do nothing), so generator now creates one costume source per additional photo and prefers archived photos.
- Verified: before/after admin catalog 131/131, 0 unrelated performance changes, events/songs/costumes hashes equal; only intended fields changed. Logged-out production pages show 欠席 勝野里奈, ルミナスウィッチーズ ×5, 前橋ウィッチーズ ×6. Preview tab closed. c86bcd72 has an unrelated newer owner draft; untouched.
- Evidence: data/performances/private/fix-2026-12-21/{fix.mjs,run.py,live-before.json,live-after.json,applied.json}.

## FxTwitter collection source — 2026-12-21 (deployed, verified)
- Owner approved commit+deploy. Commit de04c4f (all pending fixes + FxTwitter). public/performances/catalog.json refreshed from production get_performance_catalog (120 perf). Build: data/performances/private/deploy-2026-12-21/build.py. Netlify deploy 6b28bbfd ready, published 2026-12-21T05:55:21Z (interrupted once, resumed with --resume). Deployed update-performances-background digest 56a44406 = local build; bundle contains api.fxtwitter.com, no api.twitterapi.io.
- scripts/performances/fxtwitter.mjs: /2/profile/id:<userId>/statuses?with_replies=1, /2/status/<id>, retry 404/429/5xx x4, 15-page cap; incomplete timeline throws before attempts advance. Unused untracked twitterapi-budget.mjs removed during final cleanup after verifying no imports or open handles.
- Production run 2026-12-21T05:55:54Z (eventIds 500341): partial, 10 FxTwitter requests, drafted 65a20013. Draft rev a4800d0b matched source 2134204483043574229 exactly (5 songs, まだ誰も知らない明日へ half, participation empty, no invented absences). Published via publish_performance_revision (same RPC as 公開する; admin UI login is owner X OAuth only).
- Browser (prod, logged out): list shows Dec19 5曲, inline 01-05 with 1ハーフ, detail page source links parent+setlist posts, 教えてダーウィン history 79 latest Dec19. Tab closed.
- Scheduled proof: 06:01:18–06:01:26 UTC hourly run completed, no due requests; runs.txt retains exact result. 93 historical unknown ledger rows untouched. Undeployed list empty.
- Cleanup/GYST: canonical record and unused module read1–EOF; stale approval/obsolete-module state corrected. ask-matt and phase-boundaries read1–EOF, Continue scoped closeout. No application behavior changed. Production HTTP200 currently includes event500341/performance65a20013; no project file handles beyond harness cwd observed. All owned browser tabs already closed; no command sessions remain. Six local dataset-builder findings remain recorded in weekly follow-up, outside this migration cleanup.

## Weekly audit — 2026-12-21 (complete; deployed)
- Evidence: data/performances/private/weekly-2026-12-21/{audit.md,live.json,summary.json,reconciliation.json,draft-eligibility.json}. Routing: ask-matt Continue.
- TwitterAPI.io permanently discontinued 2026-12-19 (HTTP 410). Ledger +93 unknown rows x300 = 27,900 local reserved credits, not confirmed billing. Replaced in production by free FxTwitter (deployment section above).
- Sources/extractions/accounts byte-identical to 12-14 (209/104/6); prior participation ledger still applies. Discovery 135/135 window complete. Drafts 11: 10 empty (past Dec19 MARQUEE no source; Dec21 cheki today; rest future), c86bcd72 owner costume-only re-edit (not new songs). Eligible 0, published 0.
- 459641 only ■1部 in source; 459351 unmarked setlist not assignable to karaoke 1部. Withdrawn Nov1 93b9d454 unpublished, public search returns merged b86afff5 only; admin UI not re-driven this week.
- Browser (prod, logged out): list 120, Nov22 absence, Dec5 inline solos, Secret Story history 33, source links, missing copy 39/40, want/have and want-only text. Local test ownership removed; tab closed.
- Deployed 2026-12-21 (de04c4f / Netlify 6b28bbfd).

## Completed application work
- December8 application copy/grouping fixes delivered through4be66b0 and Netlify6b17bbbd. Historical evidence private/weekly-2026-12-07/ and private/copy-audit-2026-12-08.md. Current audit supersedes historical health claims. Preserve full-name credits, owner provenance, source-slot registration and local-only collection fixtures per AGENTS.md.
