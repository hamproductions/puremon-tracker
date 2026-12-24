# Current task

## Leaving Supabase — 2026-12-24 (stage 1 released; real X login not yet confirmed)
- Requested: plan, build and start a clean exit from Supabase. Runbook and decisions: docs/supabase-exit.md.
- Built: `/api/*` function over Postgres with the existing row-level security, Better Auth with X login and unchanged user IDs, images in `bromide_files`, scripts on `DATABASE_URL`, migration 0023, scripts/migrate/{copy-images,copy-database}.mjs. supabase-js removed. Two review rounds: 10 + 7 findings, all fixed. 89/89 tests, types and lint pass.
- Stage 1 with owner approval: Netlify variables set, live database backed up outside the repository (86 tables, 34,527 rows), migration 0023 applied, Netlify deploy 6b2cec09fd0a65d8ac534d0b published 10:01:43Z, 58 images copied and 64 links rewritten. Rollback deploy: 6b2a418f1ced224fbfd70624, with the exceptions in the runbook.
- Verified live: 9/9 users keep their IDs, 5/5 X logins imported, 791 ownership rows unchanged, 58/58 images match their stored hash, logged-out and cross-origin writes refused, automation run 04ceb26d completed (no due events), Home and collection photos in a browser. X accepts the client ID and secret.
- Not verified: a real X login (X blocks headless browsers), so also logged-in saves and admin publishing on the live site.
- Known cost of stage 1: functions run in us-east-2 and the database in Tokyo. /api/me takes about 0.6 s and /api/catalog 2.3 to 4.8 s. Stage 2 puts the database next to the functions.
- Next: one real X login by the owner, then a Neon Postgres 17 database in us-east-2 for stage 2. Local commits are not pushed; this account cannot run git push. `.env.example` still lists the old variables (file access denied here).
- Known, not from this work: the setlist editor cannot save a dated catalog song added by hand (`referencedSourceIds` omits releaseEvidence sources); /collections?c=… logs hydration error #418.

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

## Weekly audit follow-up — 2026-12-21 (local work complete)
- Scope: finish open audit items without push/deploy/production writes. Evidence: data/performances/private/weekly-2026-12-14/followup-2026-12-21/.
- Discovery: local `discover.mjs --refresh --max-pages 10` read 7 live Eventernote pages, cutoff crossed (oldest 2025-09-21), window complete: 135 events since 2025-10-17. 784 is the actor's all-time total, not the window denominator. 134/134 audited IDs present; 1 new future event 504670 (2027-01-17). Production checkpoint state not modified.
- Dataset audit: 1,218 findings came from the excerpt-stripped Dec 7 snapshot in public/performances/catalog.json plus 93-post local cache. Matched inputs (regenerated catalog, then snapshot restored byte-identical sha cd3d9407) gave 27; after repairs 6.
- Repairs: setlist-reviews.json record for Dec 5 image post 2129215652145807797 (image inspected ①–⑩ + 2 MC, complete). costume-backfill.json regenerated from admin-catalog-2026-12-14.json: 3 citations gain mediaIndex 0, 2 move to new single-photo sources; no existing source changed.
- Remaining 6 findings: catalog.mjs never applies eventProgramReviews (b86afff5, d55d6fa5, 6122db61); production holds those entries. Positions are not derivable from review data alone; not implemented.
- Checks: bun install --frozen-lockfile (node_modules absent), bun test 55/55 concurrency 2, node --check, git diff --check pass.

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

## December 12 Christmas live correction — published 2026-12-13
- Authorization completed: normal guarded draft/save/publish for Eventernote500513/performance dcc2e7e6-fbe6-51e0-a0cb-fb44680a5392. Revision3 c411b651-bfa9-4010-873d-19d7fac94fa1;13entries(11songs+2MC). Secret Story immediately follows Snow halation (entry9/song07). No deploy/commit/push/paidcalls/unrelatedwrites.
- Mistake corrected: original tweet omitted owner-confirmed song; explicit parent outfit evidence was left unassigned. Secret Story has manual owner provenance with no fabricated tweet quote. Performance outfit canonicalらぶティカル☆パレード ID2dfee572-6401-503f-8ad3-8f0c783b54c0, common scope explicitly owner-confirmed. Redcape retained in source quote/note, no invented costumeidentity.
- Preserved:12existingentries unchanged exceptposition;119otherpublicperformancehashes identical;all archivedposts/extractions/jobs/budget/ledgerhashes identical. Job500513 remainsreview_needed/stalenote;no unpaidboundarychange.
- Evidence: data/performances/private/dec12-teiki4-2026-12-12/correction1/{receipt.json,03-09png}. Parent read fullreceipt and independently inspected live logged-out detail13/13, outfitheader, Snow→Secretsequence, SecretStoryhistory33 withDec12latest+outfit. No consoleerrors. Parent screenshots07-09 inspected;ownedpreviewclosed.
- GYST1–EOF executed:source/retainedoutcome/correction reconciled,wrongsource-onlyassumptionfixed,normalproductioncorrectionverified. Existingmanualprovenance/outfitrules adequate;executionrepaired,no duplicaterule. ask-matt Continue. UsageCodex30%OK(asof12-13 23:40JST),Claudelimitunknown/5h231087billed;sideSonnet5.5medium,zeroColab. Correctionround1complete,no replacementagents.
- Next: correction complete; preserve unrelated tasksections. Source posts2131744364011602418/parent2131744360316449232 immutable;sourceweblookupfailed,workerfreeembedmatchedcache. Ownerconfirmationauthoritative foradditional song andcostumescope.


## Completed application work
- December8 application copy/grouping fixes delivered through4be66b0 and Netlify6b17bbbd. Historical evidence private/weekly-2026-12-07/ and private/copy-audit-2026-12-08.md. Current audit supersedes historical health claims. Preserve full-name credits, owner provenance, source-slot registration and local-only collection fixtures per AGENTS.md.
