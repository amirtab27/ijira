# iJIRA test plan (QA-0)

Owner: tester. Source of truth for requirements is PLAN.md section 4 and DECISIONS.md. This plan says how each is checked and where the check lives. Updated 2026-11-02.

## 1. Harness

| Item | Detail |
|------|--------|
| Location | `e2e/` (npm workspace `@ijira/e2e`), Playwright with two projects: `api` (HTTP, no browser) and `ui` (Google Chrome, because the Playwright browser CDN is unreachable here; override with `QA_BROWSER_CHANNEL`) |
| Run | `npm run qa` (both), `npm run qa:api`, `npm run qa:ui` from the repo root |
| What is tested | A build of the server made into `e2e/.build/`, never `server/dist`. `QA_SERVER=head` (default) builds a committed revision with `git archive`, `QA_REF` picks it (default `HEAD`). `QA_SERVER=worktree` builds what is on disk, including uncommitted work |
| Delivered baseline | `QA_REF=18cfdc3` is BE-0, BE-1 and FE-0 before the WIP commit (51eda51) |
| Contract | `docs/api/openapi.yaml` of the revision under test; `support/openapi.ts` checks responses against it, extra properties included |
| Database | `ijira_qa_test` on 127.0.0.1:5433, dropped, migrated and given one bootstrapped admin (`qa.admin`) before every run. The code refuses any name not ending in `_test`. Dev data is never touched |
| Ports | API 4100, web 5273 (`QA_API_PORT`, `QA_WEB_PORT`). Playwright starts both and stops them by PID |
| Order | One worker. API specs share a database and assert on site-wide state, so each user spec resets to a single admin first |
| Failed-sign-in budget | The server blocks an IP after 200 failed sign-ins in 15 minutes. All API specs together stay far below that; keep it so |
| Tags | Titles carry requirement and package tags, for example `@US-02 @P-33 @BE-1`. `npx playwright test -g @US-02` runs one requirement |
| Fixtures | `support/spaces.ts`: spaces, members, statuses and published workflows are made through the API. Work items have no API until BE-4, so items are inserted into the QA database (as `server/test/helpers/harness.ts` does). Non-final Done-category statuses ("QA Pass"), final Done-category statuses ("Closed"), role-restricted transitions and required-field validators are built per test, never seeded (PLAN 7.1) |
| Pending tests | A test that needs work not yet in the build under test calls `test.skip` with "expected-pending: ...", detected from the contract. Skipped is not failed; the report lists them |

## 2. Rules for this plan

- Tests assert the requirement and decision text, not the current implementation.
- A failure on code that is still in progress is "unfinished", not a defect. Defects are logged only against delivered packages (PLAN.md 6.3).
- Fixtures for multi-status columns, non-final Done statuses, restricted transitions and validators go under `server/test/fixtures/` per PLAN.md 7.1 and are loaded by tests only, never by the seed. They arrive with QA-1 for BE-3 and BE-4.

## 3. Coverage by requirement

Status: Done = automated and passing on the delivered baseline. Pending = waits on a package that has not landed (not a defect). Manual = checked by hand at the gates.

### 3.1 Branding, shell (4.1)
| ID | Check | Where | Status |
|----|-------|-------|--------|
| BR-01 | Public setting is iJIRA, admin changes it by API, others get 403, validated | `api/be0-foundation` | Done |
| BR-01 | Tab title and top bar follow the setting | `ui` FE-1 | Pending FE-1 |
| BR-02, BR-03 | No Atlassian font or text in the page; logo sizes | `ui/fe0-components` (font, markup); logo on shell | Done for FE-0, Pending FE-1 |
| U-TOK | Token colours reach computed styles; system font | `ui/fe0-components` | Done |
| U-CMP | Every component renders; modal, menu, toggle, table, drag by keyboard | `ui/fe0-components` | Done (key components) |
| N-A11Y | axe scan with contrast on the preview; focus visible; focus trap; live regions; 768 px | `ui/fe0-components` | Done for FE-0; per screen at FE-14 |
| NV-01 to NV-04 | Shell, sidebar, For you, URLs | `ui` | Pending FE-1 and later |

### 3.2 Users, roles, permissions (4.2)
| ID | Check | Where | Status |
|----|-------|-------|--------|
| US-01 | Username or email, any case; generic 401 for wrong, unknown, deactivated, deleted; 10-failure block; 8 to 128 rule | `api/be1-auth-users` | Done |
| US-01, P-30 | Forced password change after create and reset | same, `@BE-1R`; UI in `ui/fe1-shell-signin` | Done (BE-1R landed in f3b9955) |
| US-02 | Password change and reset, sessions ended, deactivate and reactivate, delete | same | Done |
| US-02, P-29, P-38 | Anonymise on delete, identifiers cleared and reusable | same, `@BE-1R` | Done |
| US-03 | Defaults, self-edit, validation | same | Done |
| US-03, P-31 | Email, employee ID, capacity admin-only | same, `@BE-1R` | Done |
| US-04 | Last sign-in stamped and listed; paging, filter, wildcards, cursor | same | Done |
| US-05, P-33 | 403 on each site-admin API; role change live; last admin guard; race of two admins | same | Done |
| N-SEC | Deny by default for every contract operation; forged cookie; 8 h idle; token and password hashed; no hash in responses; reset leaves no secret in the audit log | `api/be0-foundation`, `be1-auth-users` | Done |
| US-06, US-07 | Role matrix: 11 permissions by 3 default roles; custom roles; matrix change applies at once; last Administrator guard | `api/be2-spaces` | Done. The spec's table is not in the text documents, so the expected matrix is the one in `server/src/spaces/permissions.ts`; PM to confirm it matches the spec |
| U-GRP | User groups | `api` | Pending BE-9 |

### 3.3 Spaces to workflows (4.3, 4.5)
| ID | Check | Where | Status |
|----|-------|-------|--------|
| SP-01, SP-02 | Create from Kanban template; key rules; defaults (board with three columns, workflow, work types, priorities, scheme); site-admin only (A-03) | `api/be2-spaces` | Done |
| SP-03, P-39 | Archive hides from members, site admins only; trash 60 days, key reserved, restore | same | Done |
| P-14, U-DIR | Non-member 404 on every page; directory and filter options scoped; paging | same | Done |
| U-SET | Key locked once items exist; priorities, work types, screens, versions, components | same | Done (Fields, Priorities, Versions, Components); screens in UI wait FE-3 |
| WF-01, WF-02, P-21, P-24, P-40 | Seeded statuses, only Done final; Done-category only; QA Pass gives no resolution; flag change recalculates with history; in-use delete refused | `api/be3-workflows` | Done |
| WF-03, WF-05, P-22, P-41, P-42 | Default read-only and any-to-any; copy; site admins only edit, space admins choose; one shared draft; definition checks | same | Done |
| WF-06 | Migration mapping on status removal and on work type workflow change; counts checked; final to final keeps resolved time | same | Done |
| WF-04 | Conditions (role, assignee), validators (required field, comment), post-functions on fixture workflows; Browse/Transition permissions; archived | same | Done |
| KB-02, P-26 | Multi-status board columns, drop zones, card lozenges | needs the board API | Pending BE-6 (test.fixme in `be3-workflows`) |
| Scenario 8 (admin setup rehearsal) | UI | | Pending FE-4, QA-2 |
| FE-1 sign-in, new password, expiry, shell, sidebar | UI | `ui/fe1-shell-signin` | Done; DEF-002, DEF-003 open |
| FE-2 user admin, profile | UI: add (validation, duplicates on the field, Must change password), edit, reset, deactivate, delete (anonymised), last-admin, search and filter, axe; profile read-only fields (P-31), password change | `ui/fe2-fe3-admin` | Done |
| FE-3 directory, create space, space settings | UI: members-only directory (P-14), create (key rules), details, archive and delete site-admin only (P-39), people, permissions matrix, space home placeholder | same | Done; DEF-004 open |
| FE-4 status and workflow screens | UI | | Pending FE-4 (StatusAdmin is in the WIP commit only) |

### 3.3a Work items and collaboration (4.4)
| ID | Check | Where | Status |
|----|-------|-------|--------|
| WI-01, WI-02 | Hierarchy rules (6 refused combinations, edit re-parenting), keys 1-2-3, deleted number not reused, case-insensitive keys, moved item keeps old key with movedFrom; Move needs Delete in source | `api/be4-work-items` | Done |
| U-FLD, P-28, P-53, WI-04 | All standard fields edit, null clears, lists replace, summary 255, bare number is hours, assignee must be a member and active, required fields on create and clear | same | Done |
| P-07, P-21 | No resolution at a non-final Done-category status; set on a final one; cleared on leaving; resolution not writable | same | Done |
| WI-10, U-MNU, P-43 | History (who, when, old, new; no-op edit writes nothing; Former user), clone with sub-tasks, convert, archive and restore need Delete, delete takes sub-tasks | same | Done |
| U-WAT, P-36 | Creator and commenter watch, assignee does not; watch and stop; Edit holders manage others | `be4`, `be5-collaboration` | Done |
| WI-07, WI-08, WI-09 | Comments (rights, edited, sanitised HTML, order, paging, archived), attachments (10 MB boundary, 413, inline only for images, SVG and HTML always downloads, history), links (all wordings both ways, duplicates, rights, hidden items) | `api/be5-collaboration` | Done |
| NT-01, P-05 | Direct and Watching routing, never to the actor, one row when both, counts, mark one and all read, hidden items dropped (P-14) | same | Done |
| P-32, US-03 | Avatar upload, type read from bytes, SVG and oversize refused, removal, dropped on user delete | same | Done |
| NV-03 | Stars and recents | same | Done (API only) |
| P-54 | Mention in a description notifies | same | Pending: contract 0.5.0 says not notified yet (test.fixme) |
| U-WIV, WI-05, WI-06 screens | UI | | Pending FE-5, FE-6 |

### 3.3b Boards, Scrum, settings and time (4.5 to 4.8), contracts 0.6.0 to 0.9.0
| ID | Check | Where | Status |
|----|-------|-------|--------|
| U-BRD, P-37, P-47 | Create (name unique, filter validated with position, own space only), soft delete, last board and active sprint refuse, no restore | `api/be6-boards` | Done |
| WF-07, WF-08, WF-10, KB-03 | Columns in rank order, hidden statuses with counts for admins, WIP breach is a number, advanced mode, stale publish refused | same | Done |
| PLAN 7.1 fixtures | Multi-status column with a non-final Done-category status (QA Pass): cards carry their status, no resolution, workflow moves reflect drop zones | `api/be6-boards`, `ui/fe5-fe7-items-board` | Done (API and keyboard drag); per-status drop zones during a pointer drag not covered |
| KB-04, KB-06, P-20, P-46, N-LIVE | Kanban backlog and ranking, sub-filter, Release (Administer space only), event stream within a second | same | Done |
| SC-01 to SC-09, SC-15 to SC-17, P-09, P-19, P-49 to P-52 | Scrum template, sprint names, planning rows, Manage sprints only, start, parallel sprints, complete rules, shared sprints, closed sprints kept | `api/be11-scrum` | Done |
| SC-18 to SC-21, KB-07 | Board administrators, swimlanes, quick filters, colours, card layout, estimation, working days, filter impact, Kanban refusals | `api/be12-13-settings-time` | Done |
| TT-01 to TT-08, P-28, N-TZ | Time settings, durations (7,125 min), Log work arithmetic, edit and delete rights, roll-up, timesheet | same | Done. Observation: the automatic cut of remaining by Log work is not written to history as `remaining_estimate`; only `work_log` entries appear (contract 0.9.0 lists both fields). Not logged as a defect: WI-10 and TT-06 name the work log and its changes, which are recorded |
| WF-01 to WF-06 screens, scenario 8 | Status and workflow admin, editor, per work type choice, migration mapping, the 27 reference statuses, Deployed and Closed final, a built workflow, QA Pass gives no resolution | `ui/fe4-workflows` | Done; DEF-005 open |
| U-WIV, WI-04, WI-05, U-MNU | Work item page, create dialog, menu, redirect after move | `ui/fe5-fe7-items-board` | Done (estimates moved to the Time tracking panel, FE-12, not covered by UI) |
| KB-01 to KB-06, WF-10 | Board screen, keyboard drag, WIP, search, inline create, live updates, Release, backlog tab | same | Done; DEF-006 open |
| FE-10 Scrum backlog | Tabs, create sprint, nesting, start | `ui/fe10-scrum` | Done (smoke); drag planning, complete dialog and Active sprints board screens not yet covered |
| FE-11, FE-12 screens | UI | | Pending |

### 3.3c Search, For you, Summary, seed, collaboration screens, Scrum columns (contracts 0.10.0, commit 07a70ac)
| ID | Check | Where | Status |
|----|-------|-------|--------|
| BE-8 seed | Loaded into a scratch database `ijira_qa_seed_test` and served on port 4101: only the three default statuses, one default workflow with no rules, no multi-status columns (7.1), 12 people with a deactivated one with history, 8 work types, epic 21 of 27, Sprint 3 active with 87 items (60 planned plus 27 sub-tasks), parallel active sprint, future sprint, 44 work logs with one over estimate, isolation (FIN-only person sees no PTB), Viewer read-only | `api/seed` | Done |
| BE-7 search, For you, Summary | Key jump in any case and none for hidden items (P-14), people carry no extra fields (P-45), Assigned excludes final (P-34) and orders by due date, Recent has viewedAt, Summary tiles equal a hand count in the caller's time zone (P-20, P-48) | `api/seed` | Done |
| FE-6 | Comments add, edit with the edited mark, delete; Viewers cannot comment; activity tabs; mention reaches the bell and panel and mark all read; attachments, 10 MB refusal message | `ui/fe6-fe8-collab-search` | Done |
| FE-8 | Search groups, key jump, shortcut, hidden key gives no hint, recent on empty query; For you on real data, empty states for a new person; Summary tab | same | Done; DEF-007 open |
| FE-12 pieces | Time tracking panel, Log work "1h 30m" cuts remaining to 30 | same | Done (estimate editing and the timesheet screen not covered) |
| PO note: Scrum columns customisable | API as board administrator, Administer space, Member and Viewer (refused): rename, reorder (last column decides completion, P-07), delete (statuses hidden, items stay, count for admins, sprint treats hidden as open), add (starts empty, no status created), WIP limits (min above max refused, breach never blocks), stale edit; screens: rename, reorder, delete with Hidden panel count, add column and give it a hidden status, WIP limits, Members have no menu | `api/scrum-columns`, `ui/scrum-columns` | Done; DEF-008, DEF-009, DEF-010 open (the UI menu items are only reachable by dispatching the click) |

### 3.3d Gate 1 and Phase 2 backend retest, commit 2d1f9e5 (2026-11-09), progress log
| Area | Check | Where | Status |
|------|-------|-------|--------|
| Retest DEF-005 to DEF-010 | Statuses page permission, drag announcement, Enter in search, column menu pointer clicks, Configure columns by URL | existing UI specs, `test.fail` markers removed | DEF-006, 007, 008, 009 fixed; DEF-005 fixed for Statuses, workflow list still shows to ordinary Users; DEF-010 not retested |
| P-61 to P-64 | New column creates a status through a space-owned workflow copy; default untouched; name clash 409; atomic failure; warnings (P-63 delete with active-sprint items, P-64 last column) preview and save, never block | `api/columns-p62-p64` | Done |
| SP-01 template choice | Scrum and Kanban templates each make a board of that type | same | Done (API); the dialog's template choice is pending until the screen lands |
| SE-03 IQL | Table test over fields, operators, functions, dates, ORDER BY; validation with positions; metadata and values scoped; injection probes; paging | `api/be9-iql-filters-groups` | Done |
| U-GRP, SE-04 | Groups (admins only, names only for others, P-29, P-58), saved filters (validation, sharing levels, tabs, stars, boards that follow a filter, FILTER_IN_USE) | same | Done; DEF-011 open (name uniqueness ignores case) |
| WI-11 bulk | Status, assignee, labels, priority, sprint, delete; preview; per-item rights; 1,000 cap and 1,000-item job; no move or archive | `api/be14-bulk-csv-pages` | Done |
| SE-02 CSV | Columns, order, quoting, formula escaping including tab and carriage return, 10,000 cap and headers, signed-out refused, visibility | same | Done |
| IN-03 | Linked pages: http and https only, duplicates, rights, history | same | Done |
| WI-03 custom fields | 11 types, names, options, contexts, type screen (shown, required, order), values and refusals, defaults, clone, delete, estimate use, IQL, search, CSV | `api/be10-custom-fields` | Done |
| JIP scenarios 1 to 7 | End to end through the API | `api/jip-scenarios` | Done |
| Scenario 8 | Admin setup rehearsal on screen | `ui/fe4-workflows` | Done |

### 3.4 Later packages
Work items, boards, search, For you, Summary, Release (P-46), board delete (P-37, P-47) wait for BE-4 to BE-7. Phase 2 (QA-3 to QA-5) is out of the current slice.

## 4. Gates
- QA-1 per package: the table rows turn from Pending to Done as each package lands. Re-run `QA_SERVER=worktree` when the orchestrator says a package is ready, then against the new commit with `QA_REF`.
- QA-2 Gate 1: scenarios 1 to 8 (PLAN.md 7), side-by-side review (needs the named reviewer), BR-03 audit, a full axe pass per screen.

## 5. Latest results
See the tester's report and `docs/DEFECTS.md`. Totals are given in the report for the commit tested (c6a0f2e at the last run).

## Real-browser UI audit, 2026-11-12 (demo stack, HEAD 8e6134f, demo seed)
Scripts are outside the repo; screenshots in the session scratchpad `shots/`, one per screen, named `<feature>-<width>.png`. Defects DEF-012 to DEF-020 in docs/DEFECTS.md.

| Screen | 1440x900 | 1280x720 | Notes |
|---|---|---|---|
| Sign-in, forced password change | OK | not repeated | |
| Shell, sidebar, For you, spaces directory | OK | OK | DEF-017 console 404 |
| Create space, space settings, users, groups, statuses, workflows, custom fields, time tracking settings, profile and photo | OK | OK | |
| Ticket page, link, page link, log work, custom fields | OK | OK | DEF-016 |
| Create work item dialog | S1 | S1 | DEF-012, DEF-019 |
| Kanban board, columns, WIP, release, filter | S2 | S2 | DEF-013, DEF-014 |
| Scrum backlog, start sprint, bulk select, Active sprints, board settings | OK | OK | DEF-020 |
| Complete sprint | S2 | S2 | DEF-018, DEF-015 |
| Summary tab, timesheet | OK | not repeated | |
| Search, query, autocomplete, saved filters, bulk edit, CSV export, global search, bell | OK | OK | |
Retests on e8afe2e (2026-11-12): DEF-012, 013, 014, 016, 018 (dialog), 019 closed at 1440, 1280 and 1024. On 651a8a9 (2026-11-13): DEF-015, DEF-020 closed.

### Audit update, 2026-11-17 (HEAD 5a618ae plus the uncommitted lazy-loading change in client/src/App.tsx)
| Area | Result |
|---|---|
| Demo script docs/DEMO.md run end to end as the named people | Done 2026-11-13; mismatches DEF-021, DEF-022; the script was corrected in 73e99fc and 5a618ae |
| Create work item: editor loads, toast link opens the item | OK |
| DEF-022 comment editor focus | Closed |
| Lazy-loaded routes (all 20 in App.tsx, fresh load) | OK, no console errors |
| Ordinary user: workflow list read-only, statuses no-access (DEF-005) | Closed; e2e test rewritten |
| Start sprint, Complete sprint, Log work ("play button" report) | No broken control found; see DEFECTS.md, section Chrome re-check 2026-11-17 |
| Open product question | Create space Category dropdown opens an empty list with no message (left as is, pending PO) |

## Gate 3 report (QA-6, Phase 3 reports and dashboards), 2026-11-18
**Tested:** the working tree (uncommitted BE-16, BE-17, FE-15, FE-16 on top of 5a618ae) built with `QA_SERVER=worktree`, own stack on API 4130 and web 5340, database `ijira_qa6_test`, demo seed taken on a Wednesday. Scripts are in `e2e/qa6/` (README there); they are plain Node scripts, not yet part of `npm run qa`. Chrome at 1440x900, 1280x720 and 1024x500. Not committed.

**Verdict:** no S1 or S2. Two S3 (DEF-023 accessible names, DEF-026 empty state when the statistic has no values) and three S4 (DEF-024, 025, 027) are open, plus the two known items the coordinator named. All numbers checked against hand calculations agree. I recommend Gate 3 passes once DEF-023 and DEF-026 are fixed or accepted by the PO; nothing blocks a demo of the default (original estimate, hours) reports.

### Figures against hand calculations (SQL on the seed, independent of the API)
| Check | Result |
|---|---|
| Summary: items 143, done 61, open 82, completed sprints 1 | Pass (4) |
| Pie by status, priority, work type, assignee: total, every segment, keys list length equals count; scope=open | Pass (14) |
| Velocity Sprint 2: committed 6480 min (16 items), completed 6120 min (14 items), completed keys | Pass (3) |
| Sprint report and completed-sprints list: 16 committed, 14 completed, 2 not completed, nothing added or removed | Pass (4). First run differed on "not completed" only because my SQL left out items removed at the completion moment; the API is right |
| Burndown Sprint 3 (sub-tasks follow their parent, A-06): committed 22,470 min; scope and remaining on 17, 18 and 19 Nov (25,410 / 25,410 / 15,300) | Pass (4). Committed at the start differs from today's estimates by 60 min, which is three estimate changes after the start (+180, -360, +240); the API replays history and is right. Added 55h (7 items, 3300 min) and removed 6h (360 min) on the tiles agree |
| Working days (SC-21): dropping Wednesday makes 18 Nov non-working and the guideline falls 16852.5, 11235, 11235 (off), 5617.5, 0 | Pass |
| Workload per person (open, remaining, original), unassigned 16 | Pass |
| Time tracking: spent 4965 min, 17 items, original total | Pass |
| Created vs resolved: 143 created, 61 resolved, keys equal counts | Pass |
| Cumulative flow last day [59, 23, 61]; average age 12.66 days and open count 82; control chart 61 items, lead time per item, mean cycle | Pass |
| Epic burndown PTB-1: scope 13,410, remaining 2,460 min | Pass |
| Version report 2.4 (3 items, 0 done) and 2.3 (5 of 5), matching the versions list | Pass |
| Tile drill-through counts: burndown start 80, added 7, done 42, remaining 45 (42 + 45 = 87 items in the sprint); velocity 14; epic done 40 and remaining 10; version 3; created 143 and resolved 61 (Kanban 12 and 4); unassigned 16; pie "Done" opens 61 and "Open in search" shows 61 | Pass |

Counts: the hand-calculation scripts ran 48 checks (h1 31, h2 17); 46 passed as written and the other 2 were my own SQL (explained above). Reports permissions (h3): 39 of 39. Dashboard rules and permissions (d1): 49 of 50; the one miss was my own wrong expectation (asha.rao is also a PTB member, so she correctly sees the space-shared dashboard).

### Behaviour
| Area | Result |
|---|---|
| Scrum board: all 15 report routes and the home page (summary tiles, cards by group) | Work; units "hours" with the duration form in every tile, tooltip and table; Done follows the final flag |
| Kanban board: reports home shows only Flow and delivery and Work and people; the 7 general reports work; a Scrum-only URL falls back to the home; API answers 409 NOT_A_SCRUM_BOARD (also with a valid sprint id) | Pass |
| Units (P-71): hours (original estimate), items (issue count), story points: unit label follows the statistic everywhere | Pass; but see DEF-026 for story points |
| Banner (P-78): a Kanban board whose last column (Review) holds a non-final status shows "Review is in the last column but isn't final, so its work items aren't counted as done in reports." on every report and the home; done count stays 4 | Pass |
| "This board's items only" note (P-79): with a board filter that hides 1 of the 3 items of version 2.4 the note "Showing work items on PTB Scrum board only." shows on the version report and release burndown; absent when nothing is hidden | Pass |
| Cumulative flow note (P-83) | Pass: "Bands follow the board's current columns, so a later change to the columns redraws earlier days." |
| Scope changes table without a "By" column (P-82) | Pass |
| Data table alternative: every chart has "Show data table" with aria-expanded, a table and the right headings (burndown, burnup, velocity, epic and release burndown, version report, cumulative flow, control chart, created vs resolved, average age, workload, pie chart; Kanban general reports) | Pass. Sprint report, completed sprints and time tracking are tables already |
| Keyboard: the plot takes focus, arrow keys move between days and a live region reads the values ("Tue 17 Nov. Remaining 423.5h ..."); Enter drills | Pass; forecast wording is DEF-025 |
| Drill-through: panel with the items (25 at a time) and "Open in search" with the same count | Pass |
| axe (contrast included) on 18 report pages, the reports homes, dashboards list, dashboard, dialogs | Only DEF-001 (sidebar) on most; DEF-023 on tile and legend pages; none in the dialogs |
| Viewports 1280x720 and 1024x500: no sideways page scroll, no console errors, tiles wrap, dashboard columns stay readable | Pass (screens named `R*`, `P-dashboard-own`, `F-*` in the scratchpad `shots6/`) |

### Dashboards and permissions
| Check | Result |
|---|---|
| Who sees what: owner; ravi.menon sees his own and the space-shared dashboard; tomas.berg (QA team) also Quality watch; grace.liu (viewer) the space-shared one; ines.costa (FIN only) none; site admin sees only own plus ones shared with her space or group (P-81) | Pass |
| Hidden dashboard: GET, gadget data and copy answer 404 for non-viewers; the UI shows the same "Page not found" page as a missing id | Pass |
| View-only: a viewer's PATCH, add gadget, delete, sharing, default and layout are refused (403, layout 400); canEdit is false; dashboard unchanged | Pass |
| Copy dashboard (P-80): viewer gets a private, non-default, editable copy with the same 5 gadgets; others, including the original owner, cannot see the copy; UI Copy dashboard opens it | Pass |
| Rules: name 1 to 80 and unique ignoring case (409), 20 gadgets then 409 TOO_MANY_GADGETS, unknown gadget type 400, first dashboard not default, default moves, no Everyone level (400), sharing only to a space or group you belong to (400), deleting a group makes its dashboards private | Pass |
| Default on For you (P-73, P-80): the default is the first tab and / opens it; clearing the default falls back to Assigned to me; a user with no dashboards has no Dashboard tab | Pass |
| Gadget data follows the viewer: a PTB pie and created vs resolved gadget shared to a group that includes ines.costa answers status "unavailable" for her; recent activity lists only her spaces | Pass |
| UI: create dashboard (duplicate name shown on the field), add gadget (Pie chart with board choice), gadget menu (Move to column, Remove), Edit layout (Save layout, Cancel), Share dialog (Private, Space, Group; view-only text), dashboard menu (Edit details, Set as default, Refresh all, Delete), sidebar Dashboards | Works |
| Keyboard drag of a gadget between columns (listed open by the frontend) | In my run it worked: Space, ArrowRight, Space moved Recent activity to the second column ("Recent activity is over Created vs resolved", order saved). The menu item "Move to column 2" also works. Retest after their fix |

### Not covered, and why
- 100,000-item timing (P-12) for the reports: not run in this pass.
- Reports on a Kanban board with the Kanban backlog setting on; a board with a custom-field statistic; users in other time zones than Asia/Kolkata (the seed user's); the "Show them" link for items without an estimate (blocked by DEF-026).
- The version series is one point on the seed (no release history), so the version report plot is nearly empty; forecasts show "not enough history" because only one sprint is closed. Hand calculations of the forecast rules (last 3 sprints, last 28 days) need more history than the seed has.
- Moving a sub-task to another parent mid-sprint, status renames before migration 0016, renamed estimate field (the history limits in `docs/api/reports-rules.md`).
- The e2e suite has no automated spec for Phase 3 yet; the checks above are scripts in `e2e/qa6/` and need turning into Playwright specs.

### Gate 3 re-run on API 0.19.0, 2026-11-20
Current working tree (fresh `QA_SERVER=worktree` build, new seed on a Friday, API 4130, web 5340). The 2026-11-18 report above stands; this run adds the 0.19.0 items and repeats the figure checks.

| Check | Result |
|---|---|
| Figures against hand calculations again (h1, h2): summary, pie, velocity, sprint report, workload, time tracking, created vs resolved, cumulative flow, average age, control chart, epic burndown, version reports | 47 of 48 as written; the burndown start and the first two days differ from my SQL only because it uses current estimates while three estimates changed on 18 Nov (history: PTB-40 180 to 360, PTB-39 720 to 360, PTB-43 120 to 360). The API gives 22,470 until 18 Nov and 25,410 from then, which equals the hand figure for the days after the changes |
| Reports permissions (h3) | 39 of 39 |
| Dashboard rules and permissions (d1) | 48 of 50; both misses are my expectations (an extra dashboard I made earlier; asha.rao is a PTB member) |
| Dashboards list: scope mine and shared, sort name and recent, search word, for three users | 200 in all 12 combinations and the search works (500 fixed). An empty `search=` gives 400: DEF-029 |
| Cumulative flow drill endpoint `/reports/cumulative-flow/items?date&columnId` on both boards, two days, every column | Count equals the band count and keys equal the count in all 12 cases; unknown column 404, no date 400, a user without access 404 |
| Cumulative flow drill in the UI | Keyboard path correct (Done 61 and "61 work items"; Kanban 4); mouse always opens Done: DEF-028 |
| Pie order | Statuses in column order (To Do, In Progress, Done), priorities Highest to Lowest, the legend follows; resolution and status category sensible; work types, assignees alphabetical |
| Arrow-key gadget drag between columns | Works: Space, ArrowRight moved a gadget to the other column and Save layout stored it; ArrowLeft moves back; Escape cancels and leaves the order unchanged; the live text names the gadget it is over. Moving down within a column of one gadget does nothing, as expected |
| Dashboards list in the UI: My dashboards and Shared with me tabs | Work |
| axe on pie chart, created vs resolved, user workload, reports home and a dashboard | Unchanged: DEF-001 plus DEF-023 |

**Verdict for Gate 3:** still no S1 or S2. Open: S3 DEF-023, DEF-026, DEF-028; S4 DEF-024, DEF-025, DEF-027, DEF-029. Not covered as listed on 2026-11-18 (100,000-item timing, Kanban backlog on, custom-field statistic, other time zones, forecast with more history), and the Phase 3 checks still live as scripts in `e2e/qa6/`, not Playwright specs.
