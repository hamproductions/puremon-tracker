# Current task

- Trade partner (branch `overnight/puremon-find-trader`, not released): X search on /trade is built, a two-phone test for the QR code is in tools/trade-link-test, pasting posts is only a proposal; docs/trade-partner-options.md. Same branch: login returns to the page it started from.

## Setlists online without a review — 2026-12-27 (branch `overnight/puremon-auto-publish`, after the fan walk; off by default; not pushed)
- Measured: today's reader run on the posts of all 121 published lives. Without an open point and identical: 35. Different: 1 with the final rule (April 1, two version notes added by the owner); 2 before the rule for posts with several blocks (November 1). Left for the owner: 85. Since October: 9 of 20 would go online, 0 different. In 3 of the 36, absent members known from other sources would be missing.
- Built: rule, switch, mark, one-tap panel and the traffic it causes are in docs/hosting.md. No setlist in the archive had a second member post, so in practice the owner's tap removes the mark.
- Also fixed: automatic oshi picks go when another member is chosen, hidden picks are counted with a button to drop them, and the X link covers the day after the live.
- Next action: the owner decides on the release and on `PERFORMANCE_AUTO_PUBLISH`.

## Fan walk: trade text and lives without a setlist — 2026-12-27 (branch `overnight/puremon-fan-walk`; not pushed, not released)
- Problem 1: from a 150-card collection, a want list for one member took 16 taps, came to 551 of 280 characters and did not name the collection. Now `/trade?c=` preselects the missing oshi cards, 求 has a member filter, and the text names the collection with one line per member (266 characters). Counts stored under legacy IDs are included in 譲.
- Problem 2: a live without a published setlist disappeared the day after. Home and /attendance now list it for 7 days with 行った and a link to the #ピュアモンセトリ posts of that day. Cheki events are left out.
- Traffic: eight measured page flows send the same requests and bytes as `main`. `/trade` reads oshi only from the browser cache (`cachedOnly`), so opening it directly while logged in shows no oshi preselection. `/performances` does not list waiting lives, because it would need one more request.
- Setlist delay, open for the owner: the posts of December 26 (13:35 JST) and 27 (20:26 JST) match their lives and parse without open points, but the site shows neither. The hourly job only makes drafts; publishing needs 公開 by the owner. Whether both drafts exist was not checked, because that needs the admin. Automatic publishing of drafts without open points is not built.
- Coverage: 120 of 121 published lives have costumes (December 19 is missing), 3 have costumes per song.
- Evidence: dogfood-output/2026-12-27-fan-walk/ (ignored). Next action: release after the owner's approval, docs/hosting.md.

## State — 2026-12-27
- Live: application commit f8c3b95 since 2026-12-27 02:02 JST. Rollback: 6b2ddb94858e15688e437e10 (ad7b804), 6b2dcbb62e8fde00be5cb7e9 (before the crawler fix), 6b2d42568870c7edcdac978a (before the traffic fix).
- Traffic fixes, requested by the owner after the Supabase dashboard showed 7.4 GB of API transfer on Dec 23. The old API route is unused since Dec 24 10:00Z. 4d8fd43: new function instances take the catalog from the page cache, Postgres confirms its checksum, full reads have their own counter; 257 checks and 0 full reads in 15 minutes after the release. ad7b804: Google's crawler `GoogleOther` caused 87% of the page function runs, almost all on setlist addresses with `?from=…&entry=…` that song pages created. Song pages no longer create them, the server treats every address of a song or setlist as one page, and `public/robots.txt` covers them. Details and how to measure: docs/hosting.md.
- How the site runs, releases, cache, traffic, local preview: docs/hosting.md. Full handover: docs/HANDOFF_2026-12-25.md; the ledger of December 24 is in docs/HANDOFF_2026-12-24.md.
- First next action: after the owner publishes one setlist in the admin, open `/performances` and that setlist logged out and confirm the change is visible. If it is not, clear the tag as described in docs/hosting.md and check `RPC_CLEARS` in server/api.mjs.
- Confirmed after the release: the owner's account saved one card on the live site.
- Open, needs the owner: delete one card, publish one setlist and upload one image on the live site; choose where scheduled backups may be stored (Supabase keeps none, the only copy is the manual one from 2026-12-24).
- Open: `.env.example` still lists the old variables (file access was denied to the agent).

## Collection pages rebuild — 2026-12-25
- Requested: rebuild the collection list and the single collection; the December 24 rebuild had only changed their styling. Settled requirements: fast tapping without photos, grouping by member, owned and missing kept apart, group photos in their own section, an oshi filter that works on a phone, and obvious ways to add and delete.
- Problem measured: one row and three buttons per card. The 140-card collection was 11,824 px high on a 390 px phone (14 screens) with 424 buttons. Now about 3,200 px and one cell per card.
- Decision → reason:
  - Tapping a missing number adds the card. A bar that is always at the bottom names the actions: 追加, 削除, 減らす, 増やす → nothing depends on a hidden second tap. An owned card is only selected by the first tap; the second tap deletes a single copy → no accidental loss.
  - Cards stay in place while tapping; owned and missing are sorted again on the next view change → no jumping under the finger. Counts are always live.
  - One bar with a segment per member replaces the blue bar and the colour dots → shows whose cards are missing.
  - Photos are the default only when at least half of the cards have one (2 of 18 collections have photos). Photo replace and delete buttons appear only in 画像を管理.
- Saving cards, oshi and view settings goes through `src/lib/saveQueue.ts`: the newest value wins, a failure returns to the last confirmed value, a load that overlaps a save is repeated. Counts stored under legacy IDs are deleted only when the card reaches 0.
- Two independent reviews: 13 + 10 findings, all fixed and reproduced again with slow and failing saves. UIZZE returned no relevant screens for two queries. No separate choice of directions: the owner had asked for the work to be finished.
- Not verified: a real phone, a screen reader, deleting a card, photo upload and photo delete with a real account.

## Leaving Supabase — 2026-12-24 (stage 1 live; database stays on Supabase for now)
- Decision: keep Supabase as the database. Stages 2 and 3 in docs/supabase-exit.md are on hold. If they resume, the target is a self-hosted Postgres 17; `db.ham-san.net` was a candidate, not checked.
- Built: `/api/*` over Postgres with the existing row-level security, Better Auth with X login and unchanged user IDs, images in `bromide_files`, migration 0023, scripts/migrate/{copy-images,copy-database}.mjs. supabase-js removed. Two review rounds: 10 + 7 findings, all fixed.
- Verified live: 9/9 users keep their IDs, 5/5 X logins imported, 791 ownership rows unchanged, 58/58 images match their stored hash, logged-out and cross-origin writes refused, a real X login landed on its existing account, no X tokens stored.
- Traffic: the page function read the setlist catalog about 33,000 times between Dec 23 14:00Z and Dec 24 05:00Z; the caller is unknown. Released the same evening: transfer only when the catalog changes, and pages cached until a save clears them. 196/196 setlist and song pages open; the second visit came from the cache 196/196 times without a database read. The clear-cache function and an update run cleared their tags.
- Release 6b2d2b8b968c8ef465270e79 sent links with unknown parameters into a redirect loop for a few minutes from 14:26:58Z; rolled back and corrected in 5ba2749.
- Rollback deploys: 6b2cec09fd0a65d8ac534d0b (old design, own API) and 6b2a418f1ced224fbfd70624 (Supabase API, with the exceptions in docs/supabase-exit.md).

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
- Two independent reviews: 11 + 10 findings, all fixed and re-measured (0/121 covered titles at 320, 390, 768, 1280 px). 89/89 tests, types, lint and build pass; 12 routes without browser errors.
- First release 6b2d28e02a8cefd7f461b8e8 (14:19:23Z). In the current release ten live pages open without browser errors.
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
- The 60 s page cache of this release was replaced on 2026-12-24 (docs/hosting.md). The browser still refetches data older than 30 s.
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
- Absence of November 22, guest artist credits and costume citations published through the normal draft and publish RPCs. Evidence: data/performances/private/fix-2026-12-21/.
- Costume citations use one source per additional photo, because production sources are immutable. c86bcd72 has an unrelated newer owner draft; untouched.

## FxTwitter collection source — 2026-12-21 (deployed, verified)
- scripts/performances/fxtwitter.mjs replaced TwitterAPI.io, which closed on 2026-12-19: /2/profile/id:<userId>/statuses?with_replies=1 and /2/status/<id>, retry on 404/429/5xx, 15-page cap; an incomplete timeline throws before attempts advance. 93 ledger rows with unknown cost stay untouched.
- Weekly audit evidence: data/performances/private/weekly-2026-12-21/. 459641 has only part 1 in its source; 459351 cannot be assigned to karaoke part 1; the withdrawn November 1 draft 93b9d454 stays unpublished.

## Completed application work
- December8 application copy/grouping fixes delivered through4be66b0 and Netlify6b17bbbd. Historical evidence private/weekly-2026-12-07/ and private/copy-audit-2026-12-08.md. Current audit supersedes historical health claims. Preserve full-name credits, owner provenance, source-slot registration and local-only collection fixtures per AGENTS.md.
