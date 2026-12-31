# Current task

## All events, not only lives — 2026-12-30 (live since 04:07 JST)
- Requested: cheki events, talks, radio, stage work and older lives belong on the site too, past and coming, seen where somebody looks for the next date. How it works and how to fill or remove it: docs/hosting.md, "Events without a setlist".
- Data: 1,628 different events from Eventernote (800) and the official archive (1,479 entries); 122 have a setlist here. 754 lives without one, 672 broadcasts, 80 others. Only on Eventernote 10, only official 830. Pairs, kinds and doubles decided by hand: data/performances/event-reviews.json.
- Correction, 2026-12-30: the site starts on 2025-10-17, the day of its first setlist and the start that the owner set for the archive in October. The events since 2017 came from the order for this feature; a first correction (migration 0025, live since 10:31) read the owner's words as 2024 and was wrong too. Migration 0026 sets the right day in `group_events_start()`. 76 dates without a setlist stay: 16 lives, 14 other events, 46 broadcasts. Older rows stay in the table, unseen. Live since 10:48, looked at in Chrome at 390 and 1280 px: 153 dates, 123 of them with a setlist, nothing from before October 2025. No visitor had marked an older event. Way back: supabase/rollback/0026_group_events_start_2025.sql, then clear the cache tags.
- Decision → reason:
  - One table beside the setlist catalog, which does not change → songs, stats and live counts stay exactly as they are.
  - An event keeps its first ID and gives it to the draft of its live → marks survive when the setlist arrives.
  - Marks on dates without a setlist are counted apart → 参戦 counts lives with a setlist as before.
  - Broadcasts are folded per month → they are 45% of the new dates and nobody goes there.
  - Past events that were called off are hidden; coming ones say 中止 or 延期.
  - Unclear kinds stay イベント and keep their setlist search; only clear non-lives lose it → no setlist is missed.
  - Older years load when opened → the list stays as short as the present year.
- Measured on the finished build (390 px, processor 4 times slower, full data): slowest tap 80 ms; typing in the search 80 ms, before 312. Same API requests on Home and the list. /performances 169 to 179 KB (gzip) and 24 to 27 files; Home +0.4 KB. Page heights: Home 2,286 to 2,951 px with 22 to 31 controls, list 3,639 to 6,048 px with 289 to 335 controls.
- Released: migration 0024 at 04:03, Netlify 6b340417231c691030cd4907 (c120b60) at 04:07, 1,628 events imported at 04:08. A second import changed nothing, and the setlist catalog was identical before and after.
- Way back: restore Netlify release 6b33ea7aebe0f051cfd36d7b, then run supabase/rollback/0024_group_events.sql. Backup from before the migration: ~/puremon-backups/2026-12-30-before-0024.
- Not tried by anybody: marking an event while signed in, Safari, a real phone.
- First daily search with the new code: ran on December 31 at 00:01 JST without errors (row `discovery`: 2026-12-31, 20 events, no `eventErrors`; 0 added, changed or removed), and all 7 coming dates matched both sources.
- Known limit: new events are searched once a day, together with new lives, not hourly.

## Weekly audit — 2026-12-28 (evidence: data/performances/private/weekly-2026-12-28/audit.md)
- Automation is healthy: 174 hourly runs in 7 days, none missing; no failures since FxTwitter. Discovery matches 136/136 live events. Temporary FxTwitter errors recover on retry.
- Published on December 29 at 09:42 with the owner's approval, through the automation account: December 26 (701b8950, 西門志織 announced absent) and 27 (1abadf8d). List, detail, song history and phone layout checked.
- December 29 (a4077f3b) is online since December 31 at 14:50, read from the post of 安藤鈴菜: 4 songs, 白城もえの absent, marked 自動読み取り. 19 checks had found the post and could not assign it, because the recap shortens the title. Release 8377478 repairs that and reads first names in absences; a sentence about an absence that is not read completely now stops automatic publishing. Replay on the posts of the published lives: 62 instead of 61 matched, 0 wrong. Rule: docs/hosting.md. Evidence: dogfood-output/2026-12-31-dec29-setlist/ (ignored).
- Adding an absence from a member post needs that post archived first. The checked steps are in data/performances/private/prepare-2026-12-29/ (`run.py`, `verify.mjs`, `release.sh`).
- Released: more absence notices are read, partial or unclear ones stop automatic publishing; unknown live and song pages answer 404.
- Published lives with unresolved absences: 454364 (西門志織 and 安藤鈴菜 suggested), 456909, 494686, 497728.
- 459641, 459351 and 492121 stay unmatched. December 21 is recorded as a photo session.

## Setlists online without a review — 2026-12-28 (live, `PERFORMANCE_AUTO_PUBLISH=true`)
- Measured: today's reader run on the posts of all 121 published lives. Without an open point and identical: 35. Different: 1 with the final rule (April 1, two version notes added by the owner); 2 before the rule for posts with several blocks (November 1). Left for the owner: 85. Since October: 9 of 20 would go online, 0 different. In 3 of the 36, absent members known from other sources would be missing.
- Built: rule, switch, mark, one-tap panel and the traffic it causes are in docs/hosting.md. No setlist in the archive had a second member post, so in practice the owner's tap removes the mark.
- Also fixed: automatic oshi picks go when another member is chosen, hidden picks are counted with a button to drop them, and the X link covers the day after the live.
- Trade partner (same release): X search on /trade is built, a two-phone test for the QR code is in tools/trade-link-test, pasting posts is only a proposal; docs/trade-partner-options.md. Same branch: login returns to the page it started from.

## Fan walk: trade text and lives without a setlist — 2026-12-27 (live)
- Problem 1: from a 150-card collection, a want list for one member took 16 taps, came to 551 of 280 characters and did not name the collection. Now `/trade?c=` preselects the missing oshi cards, 求 has a member filter, and the text names the collection with one line per member (266 characters). Counts stored under legacy IDs are included in 譲.
- Problem 2: a live without a published setlist disappeared the day after. Home and /attendance now list it for 7 days with 行った and a link to the #ピュアモンセトリ posts of that day.
- Traffic: eight measured page flows send the same requests and bytes as `main`. `/trade` reads oshi only from the browser cache (`cachedOnly`), so opening it directly while logged in shows no oshi preselection.
- Coverage: 120 of 121 published lives have costumes (December 19 is missing), 3 have costumes per song.
- Evidence: dogfood-output/2026-12-27-fan-walk/ (ignored).

## State — 2026-12-27
- Live: Netlify release 6b35eccc52d2c2539b54f8c7 (8377478, only the update function differs) since 2026-12-31 14:49 JST. Rollback: 6b340417231c691030cd4907 (c120b60); before that 6b33ea7aebe0f051cfd36d7b, together with the SQL named above; before that 6b33a474f85b377e09ab64f4, 6b3303199f21f4c86ce3c7ca (5d86a71), 6b31396a8c4c4918aa220daa (663cdd8), 6b311b963805519f8cda2e26 (22f1a0d, and delete the variable `PERFORMANCE_AUTO_PUBLISH`), 6b2ff245d682316f17b88bac (f8c3b95), 6b2ddb94858e15688e437e10 (ad7b804), 6b2dcbb62e8fde00be5cb7e9 (before the crawler fix), 6b2d42568870c7edcdac978a (before the traffic fix).
- Traffic fixes, requested by the owner after the Supabase dashboard showed 7.4 GB of API transfer on Dec 23. The old API route is unused since Dec 24 10:00Z. 4d8fd43: new function instances take the catalog from the page cache, Postgres confirms its checksum, full reads have their own counter; 257 checks and 0 full reads in 15 minutes after the release. ad7b804: Google's crawler `GoogleOther` caused 87% of the page function runs, almost all on setlist addresses with `?from=…&entry=…` that song pages created. Song pages no longer create them, the server treats every address of a song or setlist as one page, and `public/robots.txt` covers them. Details and how to measure: docs/hosting.md.
- How the site runs, releases, cache, traffic, local preview: docs/hosting.md. Full handover: docs/HANDOFF_2026-12-25.md; the ledger of December 24 is in docs/HANDOFF_2026-12-24.md.
- First next action: after 15:00 on December 31, check that the setlist of 2026大晦日スペシャル (295270be) comes online, or why it stayed a draft.
- Confirmed after the release: the owner's account saved one card on the live site.
- Open, needs the owner: delete one card, publish one setlist and upload one image on the live site; choose where scheduled backups may be stored (Supabase keeps none; manual copies are from 2026-12-24 and 2026-12-30).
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
- Not verified: saving with a real account, image upload and setlist publishing in the new design.

## Reasons to come back: attendance record, live Home, mobile tab bar — 2026-12-22 (deployed, verified)
- Home opens with the latest setlists, the next lives and the attendance record; 行った/行く marks feed /attendance. A bottom tab bar replaces the drawer on phones.
- Storage: logged out in localStorage `puremon:attendance`; logged in one `user_preferences` row per date, key `attended:<id>`. Local marks move to the account at login. Marks made offline upload on reconnect.
- The ID of a live is stable from draft to publication. Repertoire total = originals in published setlists; counts are lives, not repeats.
- GitHub workflow Deploy to Netlify is disabled because it would publish static files without functions; release with scripts/deploy-netlify.py.

## Back office + public UI consistency, automation repair — 2026-12-22 (deployed; first scheduled run not yet observed)
- Automation: first check at event end; misses retry hourly for 14h, then 6-hourly to 72h, then review_needed. One failing account or post does not abort a run. Migration 0021 adds admin status and retry/dismiss.
- Editor split into admin/editor/*, one-click save and publish; automation notes are stripped on publish. Public pages share FilterChip, Disclosure and LabeledField.
- 7 published shows carry automation text in the notes field; not rendered publicly, not changed.

## Production data fixes — 2026-12-21 (published, verified)
- Absence of November 22, guest artist credits and costume citations published through the normal draft and publish RPCs. Evidence: data/performances/private/fix-2026-12-21/.
- Costume citations use one source per additional photo, because production sources are immutable. c86bcd72 has an unrelated newer owner draft; untouched.

## FxTwitter collection source — 2026-12-21 (deployed, verified)
- scripts/performances/fxtwitter.mjs replaced TwitterAPI.io, which closed on 2026-12-19: /2/profile/id:<userId>/statuses?with_replies=1 and /2/status/<id>, retry on 404/429/5xx, 15-page cap; an incomplete timeline throws before attempts advance. 93 ledger rows with unknown cost stay untouched.
- The withdrawn November 1 draft 93b9d454 stays unpublished.
