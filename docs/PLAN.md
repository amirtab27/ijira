# iJIRA build plan: Phases 1 and 2

Date: 2026-11-01. Owner: project manager. Status: **built, in final fix pass** (2026-11-10); Phase 3 reports and dashboards added to scope 2026-11-17 (P-68 to P-77). BE-0 to BE-15, FE-0 to FE-14 (first pass), DS-0 to DS-10, QA-0 and QA-1 are committed. Gate 1 and Gate 2 sign-off by QA and the PO are pending. The PO's answers P-01 to P-67 are applied. No PO decisions are pending.

Roles: **BE** backend, **FE** frontend, **DS** UI/UX designer, **QA** tester, **PM** project manager, **PO** product owner.

## 1. Summary

Build spec Phases 1 and 2 on React, NestJS and PostgreSQL, using Jira in Practice (JIP) for seed data and scenarios. Phase 1 delivers a working Kanban tracker; Phase 2 adds Scrum, time tracking, custom fields and the query language.

Each phase ends with a gate: QA runs the phase's acceptance checks against seeded data, the PO reviews a demo, and the PO approves the move to the next phase.

No durations are given; none has been estimated.

This plan cites decisions by their DECISIONS.md ID. Three deviate from the spec on purpose: P-07 (Resolution), P-09 (SC-16) and P-23 (WF-02).

## 2. Scope against the spec's phase list

Spec section 1 defines "must" as version 1 and "should" as movable to a later phase. Few requirements carry either word, so **an unmarked requirement is treated as a must**. "Must" does not mean "this build": most Phase 3 and 4 items are version 1 musts that this build leaves out by D-02.

### 2.1 In this build, named by the spec's phase list
- **Phase 1:** sign-in, users and roles; spaces and settings; work items with standard fields, item view and create dialog; comments, attachments, history; workflows with categories; Kanban board; global search.
- **Phase 2:** backlog, sprints, parallel sprints; Scrum board and board settings; estimation, time tracking, work log; custom fields; query language and saved filters.

### 2.2 Out of this build
- **Phase 3:** RP-01, RP-02, RP-03, RP-05 and RP-04 are now in this build (P-68 to P-83), after Phases 1 and 2. Excel export stays in the backlog.
- **Phase 4:** NT-02, NT-03, NT-04; AU-01 to AU-03; IN-01, IN-02, IN-04, IN-05; dark theme.
- The dashboard (D-05). See BACKLOG.md.

### 2.3 "Should" items (P-04, P-11)

| ID | Item | Position |
|----|------|----------|
| TT-08 | My timesheet | **In**, last in Phase 2 |
| US-01 (SSO part) | Entra ID SSO | **In this build (P-89)**, built by the intern; four product questions open in docs/intern-brief.md |
| US-08 | Item security levels | Out, backlog |
| SE-05 | Filter subscriptions | Out, backlog |
| NT-04 | Teams notifications | Out, Phase 4 |
| Dark theme | | Out, Phase 4 |

### 2.4 Requirements whose phase the spec left unclear, as now settled

| Requirement | The problem | Position |
|-------------|-------------|----------|
| BR-01 to 03, NV-01 to 04, tokens, components | Not named in any phase | Phase 1 (inferred) |
| NV-01 | App switcher and help have no target; bell had no phase | Switcher and help hidden (P-02); bell in, for in-app only (P-05) |
| NV-02 | Plans never specified; Dashboards is RP-04; Filters is Phase 2 | Plans and Dashboards hidden (P-02); Filters in Phase 2 |
| SP-05 | Tabs named but not described, or in later phases | Build: Summary, Kanban board, Releases on both board types (P-35), Components, and Backlog for Kanban with KB-04 (Phase 1); Backlog for Scrum, Active sprints, List (Phase 2). Backlog: Timeline, Calendar, Forms. Hidden: Reports, Development (P-02) |
| U-SUM Summary tab | Described, no ID, overlaps RP-01 counters | Phase 1 (P-02). "Completed" means final status, dated by resolved time (P-20) |
| U-SET settings pages | Notifications, Automation and Development tools configure Phase 4 features | Those three hidden (P-02) |
| WI-04 | Phase 1 dialog includes estimate and required custom fields | Estimate field in Phase 1; custom fields added in Phase 2 |
| WI-07 | Phase 1 @mentions "notify" | In-app notification (P-05) |
| WI-11, SE-02 | Search page and bulk edit not named | Phase 2 (inferred); bulk edit needs sprints |
| SE-02 | Export includes Excel | CSV in Phase 2; Excel in Phase 3 (P-04) |
| U-MNU item menu | Exports and Print have no phase | Print in; Word and XML backlog; Excel Phase 3 (P-04) |
| SP-04, SC-18 | Boards use a query-language filter in Phase 1 | Handled by sequence; see section 5.2 |
| WF-08/11 acceptance | The test reads the sprint report, a Phase 3 feature | Phase 2 check uses the Complete sprint summary; sprint report check moves to Phase 3 |
| SC-17, SC-21 | Depend on Phase 3 reports | Store data now; display in Phase 3 |
| SC-01, SC-10 | Insights toggles and feedback have no defined content | Insights hidden; feedback omitted (P-02) |
| NT-01 | Phase 4 names only "email and Teams" | **In**, end of Phase 1 (P-05) |
| RP-04 | No phase | In this build, after Phase 2 (P-04, P-69) |
| RP-05 | No phase; applies to reports | In this build with the reports (inferred, P-68) |
| IN-03 | No phase | **In**, Phase 2 (P-04) |
| All section 15 NFRs | No phase | Applied as P-12 |
| Side-by-side review | 10 screens, one of which is reports | 9 screens, best effort against public docs (P-01) |

### 2.5 Spec conflicts, as settled
- WF-01 against WF-11 and SC-16 on the meaning of done: P-07, detailed by P-17 to P-21.
- SC-16 against SC-15 on open sub-tasks: P-09; "open" means not in the last column (P-19).
- SP-01, SP-05, KB-01 and section 14 against SP-04 and JIP on board types: P-03, board type belongs to the board.
- US-01 "should" against the Security NFR on SSO: P-11, password now; SSO with Entra ID now in this build (P-89).
- SC-04 "ranked by priority" against SC-05 drag ranking: assumption A-07. SC-04 "overdue" against SC-12 "due today or overdue": assumption A-08, off-switch P-17.

**Reports (P-70):** reports count done as a final status, dated by resolved time. A last-column item with a non-final status is not done in reports.

**Consequence of P-07 for testers:** a ticket can sit in the last column with a green tick and have no resolution, if that column holds a non-final status. That is expected, not a defect. On the seeded default board this cannot arise, as the last column holds Done, which is final; fixtures must cover it.

## 3. Work packages

Order within a role is the build order, except that P-59 (PO, 2026-11-03) pulls Scrum forward. Build order: backend BE-6, BE-11, BE-12, BE-13, then BE-7, BE-8, BE-9, BE-10, BE-14, BE-15; frontend FE-4, FE-5, FE-7, FE-10, FE-11, FE-12, then FE-6, FE-8, FE-9, FE-13, FE-14. Numbers are unchanged. A package is ready when its dependencies are met; see section 6 for what "ready" and "done" mean.

### Designer
| WP | Content | Needs |
|----|---------|-------|
| DS-0 | Tokens, type, density, Lucide icon map, copy conventions | Spec section 2 |
| DS-1 | Component inventory and states | DS-0 |
| DS-2 | Shell, top bar, sidebar, sign-in, For you, space directory, tab bar, notification panel | DS-1 |
| DS-3 | User admin, profile with admin-only fields and avatar upload (P-31, P-32), forced password change screen (P-30), create space, space settings | DS-2 |
| DS-4 | Work item view, create dialog, activity, item menu | DS-2 |
| DS-5P | **Closed, rejected for now (P-22).** `docs/design/workflow-proposal.md` stays as an unapproved reference. Nothing may be built or seeded from it | |
| DS-5 | **Critical (5.6).** Site status admin (create, category, final flag), workflow editor and list view, migration mapping, configure columns dialog, card status lozenge in multi-status columns | DS-2 |
| DS-6 | Kanban board, drag states, WIP, Release, Kanban backlog tab (KB-04), creating and deleting a board (P-37; no restore screen, P-47), Summary tab (due-soon count per P-48), global search with the profile card (P-45) | DS-4, DS-5 |
| DS-7 | Backlog, sprint header and menu, Start and Complete sprint dialogs | DS-6 |
| DS-8 | Active sprints, swimlanes, board settings | DS-7 |
| DS-9 | Time tracking bar, Log work dialog, work log tab, timesheet | DS-4 |
| DS-10 | Custom field admin, search page, query editor, saved filters, bulk edit, List tab, linked pages, user groups admin | DS-3 |
| DS-12 | Email content: subject and body for the "assigned to me" email and its grouped form, plain text and HTML, with the item key, title, who changed it, and a link (P-86, P-87). No preferences screen (P-84) | DS-4 |
| DS-11 | Reports tab and report screens (RP-01 to RP-03, RP-05; Kanban boards show RP-03 only, P-74), the completed-sprints list, burndown with scope-change marks (P-75) and the board's estimate unit (P-71), and dashboards: list, default marker, the default dashboard as the first For you tab with /for-you opening it (P-80), Copy dashboard, the information banner for a board whose last column is not final (P-78), the version report's this-board note (P-79), the Scope changes table without a By column (P-82), the cumulative flow note (P-83), gadget picker for the six P-72 gadgets, layout, view-only share dialog (P-73), sidebar entry (P-69) | DS-10 |

### Backend
| WP | Content | Needs |
|----|---------|-------|
| BE-0 | NestJS project replacing the Express draft; migrations; baseline schema review (section 5.3); error format; OpenAPI pipeline; audit log; auth guard skeleton; product name setting by API only (P-16, P-27) | |
| BE-1 | Sign-in, sessions, users, profile, site roles. **Delivered; see BE-1R** | BE-0 |
| BE-1R | **Rework for P-29 to P-31:** anonymise on delete, also clearing username, employee ID and avatar (P-38), with the unique username and email rules adjusted so that several "Former user" rows can exist; forced password change; admin-only profile fields refused on `/me`. **User preferences API** over the existing `user_preferences` table: sidebar, tab order and hide, last selected board. Breaking changes noted for FE-1 and FE-2 | BE-1 |
| BE-2 | Spaces, Kanban template (Scrum in BE-11), roles, permission checks with members-only visibility, settings data, versions, components, trash | BE-1 |
| BE-3 | **Critical (5.6).** Statuses with site-wide final flag (P-21), default workflow, workflow editing, per-type scheme, transitions, conditions, validators, post-functions (set resolution on final statuses only), recalculation when a final flag changes (P-24), migration on change | BE-2 |
| BE-4 | Work items: hierarchy, keys, fields, duration parser (moved from BE-13, for the estimate field), transitions, resolution on final status, history, move, clone, convert, archive (P-43) | BE-3 |
| BE-5 | File storage, attachments, avatar upload (P-32), comments, mentions, links, watchers with auto-watch (P-36), stars, recents, in-app notifications | BE-4 |
| BE-6 | Boards (type per board), creating and soft-deleting a board (P-37; no restore endpoint, P-47), columns, WIP, Kanban rules, Kanban backlog with rank (reused by BE-11), release (Administer space only, P-46), sub-filter, live updates, minimal board filter | BE-4 |
| BE-7 | Global search (people results carry name, email, time zone, P-45), For you, Summary counts (due soon excludes final-status items, P-48). Publishes the For you contract ahead of implementation, for FE-1's mocks. Built after BE-13 (P-59) | BE-5 |
| BE-8 | Phase 1 seed on the default statuses and workflow (P-22), kept apart from test fixtures, hardening, fixes | BE-7 |
| BE-9 | Query language (IQL) parser and compiler, user groups, saved filters, sharing, full board filters. Built after BE-8 (P-59) | BE-8 |
| BE-10 | Custom fields: definitions, contexts, values, IQL fields, seeded team fields | BE-9 |
| BE-11 | Scrum template and boards, sprints, rank, backlog, parallel and linked sprints, Start and Complete rules. Uses BE-6's minimal board filter, not BE-9 (P-59, 5.2) | BE-6 |
| BE-12 | Scrum board settings: swimlanes, quick filters, card colours and layout, estimation, working days | BE-11 |
| BE-13 | Time settings, estimates (parser from BE-4), work logs, roll-up, timesheet. Built before BE-7 (P-59) | BE-4, BE-12 |
| BE-14 | Search page data, inline edit, bulk edit, CSV, linked pages | BE-9, BE-10, BE-11 |
| BE-15 | Phase 2 seed, performance fixes, hardening | All above |
| BE-16 | Reports data API (P-68, P-70 to P-77). Burndown, burnup and velocity use each board's estimation statistic (P-71) and show mid-sprint scope changes (P-75). Reports are open to members who can browse, filtered by permissions; Scrum boards get RP-02 and RP-03, Kanban boards RP-03 only (P-74). Adds demo history to the seed, with no backfill (P-77). Reports follow the final flag, with an information banner on a board whose last column is not final; the sprint report and Complete sprint follow the last column (P-78). The version report covers this board's items only, with a note (P-79). The Scope changes table has no "By" column for now (P-82). Cumulative flow uses the board's current columns and carries a note that column changes redraw earlier days (P-83). BE-16 documents, as engineering choices: the control chart's cycle time, how created vs resolved counts a reopened item, the forecast averages, and whether sub-tasks follow their parent in epic and version scope. Scrum first (RP-02): burndown using the SC-21 working days and the board's estimation statistic (SC-20), burnup, sprint report, velocity, epic burndown, release burndown, version report, and the SC-17 completed-sprints list; then RP-03 reports and the RP-01 summary; every figure carries the item keys for drill-through (RP-05). "Done" is a final status dated by resolved time. Reads sprint membership history and status history; if that history is missing from BE-11 and BE-4, adds it. Permission filtering always on. Check: each report matches a hand calculation on the seed; 100,000-item timing within P-12 | BE-15, final Phase 2 fixes |
| BE-18 | Email notifications (P-84 to P-87). SMTP settings from environment variables (host, port, user, password, secure flag, from address, public base URL for links); with no SMTP host set, nothing is sent and the app works as before. Queue in the database with retries and backoff; a failure to send never blocks or slows the user's action, and is logged. Short grouping delay (default 60 seconds, configurable): one email per recipient lists a burst of assignments. Only "assigned to me" emails by default, behind an event list that can be widened later. Skips: the actor's own action, a user with no email address, a deactivated user, and an item the recipient can no longer see. Check: assigning an item creates one email to the assignee only; three assignments within the delay give one email listing all three; assigning to yourself sends nothing; a user with no email gets nothing and no error; with SMTP down the assign succeeds, the email is retried then marked failed and logged; the demo inbox catches every email; no email ever goes to a real address when the test inbox is configured | BE-5, DS-12 |
| BE-19 | **Intern.** Microsoft Entra ID single sign-on (US-01, P-89) in `server/src/sso/`, `server/src/auth/` and the sign-in page, migrations 0030 to 0039 (P-91). Starts after the intern's testing week (P-88), and its rules wait on the four open questions in docs/intern-brief.md. Check: an Entra ID user signs in and lands on For you; a refused or unmatched user sees a clear message; session rules (8 h idle) apply; the outcome of each of the four questions is tested once decided | BE-1R, PO answers |
| BE-20 | Jira importer (IN-04), the final cut-over step (P-90) | All other packages built and tested |
| BE-17 | Dashboards and gadgets API (P-69, P-72, P-73): several personal dashboards per user, a default dashboard flag, first gadgets Filter results, Assigned to me, Sprint burndown, Created vs resolved, Pie chart and Recent activity, layout, view-only sharing to one group or space at a time, no Everyone; only your own dashboard can be default and the first is not default automatically; site admins cannot see others' dashboards (P-81); Copy dashboard for viewers of a shared one (P-80); For you reads the default dashboard, gadget data (reusing BE-16 and filters), permissions. Check: sharing and viewer-permission rules enforced; non-members get 404 | BE-16 |

### Frontend
| WP | Content | Needs |
|----|---------|-------|
| FE-0 | Scaffold, tokens as CSS variables, resource-file strings, generated API client, component library | DS-0, DS-1, BE-0 |
| FE-1 | Shell, sign-in, forced password change, routes, keyboard shortcut framework, For you built against mocks of the contract. Mocks stay in dev and tests. Each For you section appears in the real app when its package lands, per `docs/design/screens/shell.md` section 2: absent until then, not disabled | DS-2, BE-1, BE-1R |
| FE-2 | User admin, profile; avatar upload switches on with FE-6 | DS-3, BE-1R |
| FE-3 | Space directory, create space, space settings | DS-3, BE-2 |
| FE-4 | **Critical (5.6).** Site status admin, workflow editor and list view, migration mapping | DS-5, BE-3 |
| FE-5 | Work item view (page, panel, modal), create dialog, inline create | DS-4, BE-4 |
| FE-6 | Comments, attachments, links, activity tabs, notification panel, avatar upload. Built after FE-12 (P-59) | FE-5, BE-5 |
| FE-7 | Kanban board, Kanban backlog tab, creating and deleting a board, configure columns, drag and keyboard drag, live updates | DS-6, BE-6, FE-5 |
| FE-8 | Global search (people open a profile card, P-45), Summary tab, For you switched on with real data. Built after FE-12 (P-59) | DS-6, BE-7 |
| FE-9 | Custom fields: admin and rendering on item, create dialog | DS-10, BE-10 |
| FE-10 | Scrum backlog (extends FE-7's Kanban backlog), sprint controls and dialogs | DS-7, BE-11 |
| FE-11 | Active sprints, swimlanes, board settings | DS-8, BE-12, FE-7 |
| FE-12 | Time tracking bar, Log work, work log tab, timesheet | DS-9, BE-13 |
| FE-13 | Search page, query editor with autocomplete, filters, bulk edit, List tab, linked pages, user groups admin | DS-10, BE-9, BE-14 |
| FE-14 | Accessibility, tablet, browser and performance pass | All above |
| FE-15 | Reports tab and reports UI, Scrum first, then Kanban and general; segment drill-through; completed-sprints list | DS-11, BE-16 |
| FE-16 | Dashboards UI and gadgets (P-72), several dashboards, mark as default and show it on For you (P-73), view-only shared dashboards, sidebar Dashboards entry; chart segments link to items | DS-11, BE-17, FE-15 |

### Tester
| WP | Content | Needs |
|----|---------|-------|
| QA-0 | Test plan from section 4; API and Playwright harness; review of the seed scenarios | BE-0 |
| QA-1 | Phase 1 API and permission tests, run per package as it completes; multi-status and non-final fixtures (section 7.1) | BE-1 to BE-6, then BE-7 when it lands (P-59) |
| QA-2 | Phase 1 end-to-end, admin setup rehearsal (scenario 8) and side-by-side review; **Gate 1 report (scope per P-60)** | Gate 1 scope (P-60): FE-1 to FE-5, FE-7, FE-10 to FE-12, BE-1 to BE-6, BE-11 to BE-13, named reviewer. FE-6, FE-8 and BE-7, BE-8 move to Gate 2 |
| QA-3 | Phase 2 API tests, including a large IQL test set | BE-9 to BE-14 |
| QA-4 | Phase 2 end-to-end and JIP scenarios | FE-9 to FE-13, BE-15 |
| QA-5 | NFR tests per P-12, regression; **Gate 2 report (P-60)** | QA-4, FE-14 |
| QA-7 | Email tests against the BE-18 checks, using the local test inbox, including SMTP down, no email address, self-assignment, grouping and permissions | BE-18 |
| QA-6 | Phase 3 tests: report numbers against hand calculations on seed data (including working days and completed sprints), permission filtering, dashboard sharing, drill-through counts, end-to-end of the demo path for reports; **Gate 3 report** | BE-16, BE-17, FE-15, FE-16 |

### Project manager
Keep DECISIONS.md, PLAN.md and DEFECTS.md triage current. Route questions to the PO. Run the gates.

### Recommended agent sequence
1. Done: DS-0, DS-1, BE-0.
2. QA-0, DS-2 and BE-1 in parallel. Agents run sequentially where they touch the same files.
3. FE-0, once DS-1 and BE-0's first `openapi.yaml` exist.
4. Vertical slices, DS then BE then FE then QA: BE-1 to BE-3 with their screens, then the work item, then Kanban.
5. After P-59: BE-6 then BE-11 to BE-13 with FE-4, FE-5, FE-7, FE-10 to FE-12 (Kanban, Scrum, time tracking). Gate 1, PO demo (scope per P-60).
6. Then BE-7 and BE-8 with FE-6 and FE-8 (search, For you, Summary, comments), then IQL (BE-9), custom fields, search page and bulk edit (BE-10, BE-14).
7. QA-5, final gate, PO demo.

## 4. Requirement traceability

Spec IDs are as printed. **U- IDs are issued by the PM** for section-level requirements the spec leaves unnumbered. "Ph" is the phase: 1, 2 or Out. "(i)" means inferred, not named in the spec's phase list.

### 4.1 Branding, shell, navigation
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| BR-01 | Product name | 1(i) | BE, FE, DS | BE-0, DS-2, FE-1 | P-16 | "iJIRA" in top bar and sign-in; tab title reads "<page> – iJIRA"; changing the one setting through the admin API, which has no screen (P-27), changes all of them |
| BR-02 | Logo | 1(i) | FE, DS | DS-0, FE-1 | Logo input | 24 px in top bar, 48 px on sign-in, used as favicon |
| BR-03 | No Atlassian marks | 1(i) | DS, QA | DS-0, QA-2 | | Audit finds no Atlassian logos, icons, illustrations or font; only Lucide and system fonts |
| U-TOK | Visual tokens (section 2) | 1(i) | DS, FE | DS-0, FE-0 | | Tokens file holds each spec value; UI uses tokens only. Best effort: the spec's check against a live screen cannot be done (P-01) |
| U-CMP | Required components (section 2) | 1(i) | DS, FE | DS-1, FE-0 | U-TOK | Every listed component exists with its states and keyboard behaviour |
| NV-01 | Top bar | 1(i) | FE | DS-2, FE-1, FE-6 | | Logo, search, Create, bell, settings and profile work; settings shows for admins only; app switcher and help absent (P-02) |
| NV-02 | Sidebar | 1(i); Filters 2 | FE | DS-2, FE-1, FE-3 | | For you, Recent, Starred, Filters, Spaces, More spaces, Customize; Plans absent (P-02); Dashboards joins once FE-16 lands (P-69); spaces expand to boards; collapses; resizes; state persists |
| NV-03 | For you home | 1(i) | BE, FE | FE-1 (mocks), BE-7, FE-8 | BE-5 | Shows assigned, recent, starred, watched items for the signed-in user, on real data once BE-7 and FE-8 land (after Scrum, P-59); Assigned to me excludes final-status items (P-34) |
| NV-04 | Stable URLs | 1(i) | FE | FE-1 onward | | The three URL forms open the right view directly when signed in; a signed-out user returns there after sign-in |

### 4.2 Users, roles, permissions
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| US-01 | Password sign-in; SSO (should) | 1; SSO in this build (P-89), BE-19 | BE, FE | BE-1, FE-1 | BE-0 | Username or email both work; wrong password gets a generic error; passwords under 8 or over 128 refused, no other rule (P-30); after an admin reset or on a new admin-created account, nothing else is usable until the password is changed (P-30) |
| US-02 | Change, reset, deactivate, delete | 1 | BE, FE | BE-1, BE-1R, FE-2 | US-01 | Deactivated user cannot sign in or be assigned, and their history remains. Deleted user shows as "Former user" everywhere, with credentials, username, employee ID and avatar cleared and text others wrote untouched (P-38), no restore path, and two deleted users can coexist (P-29). Last active site admin can't be deactivated or deleted (P-33) |
| US-03 | Profile | 1 | BE, FE | BE-1, BE-1R, BE-5, FE-2, FE-6 | | Self-edit: display name, avatar, time zone. Admin only: email, employee ID, weekly capacity, refused at API level for others (P-31). Avatar upload works; initials by default (P-32). Capacity defaults to 40 |
| US-04 | Last sign-in | 1 | BE, FE | BE-1, FE-2 | | Updated on sign-in; visible in admin list |
| US-05 | Site roles | 1 | BE | BE-1 | | A User gets 403 on each site admin API; last active site admin can't be demoted (P-33) |
| US-06 | Space roles, custom roles | 1 | BE, FE | BE-2, FE-3 | US-05 | Default three exist; Developer, QA, SME can be added; People page assigns them |
| US-07 | Permission scheme | 1 | BE, QA | BE-2, FE-3, QA-1 | US-06 | Matrix test: each of the 11 permissions, each default role, against the spec table, at API level |
| U-GRP | Minimal user groups (P-13) | 2 | BE, FE | BE-9, FE-13 | US-05 | Site admins create groups and add users; others refused; deleting a group makes filters shared with it private to their owners (P-58); `membersOf()` and filter sharing use them |
| US-08 | Security levels (should) | Out (P-04) | | Backlog | | |

### 4.3 Spaces
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| SP-01 | Create from template | 1; Scrum 2 | BE, FE | BE-2, FE-3, BE-11 | | Key validated (2–10 uppercase, unique). The create dialog offers Scrum or Kanban (P-66) |
| SP-02 | Creation defaults | 1 | BE | BE-2, BE-3, BE-6 | WF-03 | New space has a board, default workflow, work types, permission scheme |
| SP-03 | Archive, restore, trash | 1 | BE, FE | BE-2, FE-3 | | Only site admins archive or delete spaces; others refused. Archived spaces are hidden from members. Archive and restore work; deleted space restorable for 60 days, purged after (P-39) |
| SP-04 | Multiple boards with filters | 1; full 2 | BE, FE | BE-6, BE-9, BE-11 | P-03 | Two boards in one space show different items by filter. From Phase 2, one space holds a Scrum and a Kanban board |
| U-BRD | Creating and deleting boards (SP-04, P-37) | 1; Scrum 2 | BE, FE, DS | DS-6, BE-6, FE-7, BE-11 | US-07 | Holder of Administer space adds a board with name, type and filter, or deletes one; others refused. Delete is soft: items remain in the space; refused during an active sprint and for the space's last board (P-37). No restore screen for deleted boards (P-47) |
| SP-05 | Tab bar | 1, 2 | FE | BE-1R, FE-3, FE-13 | | Tabs follow the selected board (P-03) and the list in section 2.4; Releases shows on both board types (P-35); a user's hide and reorder persists and affects only that user |
| U-DIR | More spaces directory | 1 | BE, FE | BE-2, FE-3 | | Search and filters by category and lead; lists only the user's spaces, all for site admins (P-14) |
| U-SET | Settings pages: Details, Summary, Work types, Workflows, Fields, Priorities, People, Permissions, Versions, Components | 1 | BE, FE | BE-2, BE-3, FE-3 | | Each page edits its data; non-admin blocked; key read-only once items exist |
| U-SUM | Summary tab | 1 | BE, FE | BE-7, FE-8 | | Counts match a hand count on seed data; "completed" counts final statuses by resolved time (P-20); due-soon count excludes final-status items (P-48); breakdowns and workload correct |

### 4.4 Work items
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| WI-01 | Hierarchy | 1 | BE, FE | BE-4, FE-5 | Work types | Sub-task needs level-0 parent; level-0 parent can only be epic; other combinations rejected |
| WI-02 | Keys | 1 | BE | BE-4 | | Spec test: PTB-1, 2, 3; delete PTB-2; next is PTB-4. Moved item gets a new key; old URL redirects |
| U-FLD | Standard fields | 1 | BE, FE | BE-4, FE-5 | | Each field stores and edits in place; an assignee must be a member of the space, so site admins with no role are added first (P-53); resolution is set on entering a final status and on no other (P-07), including a fixture status in the Done category not marked final; leaving clears it; final to final keeps the first resolved time (P-21); Summary limited to 255 |
| WI-03 | Custom fields and team set | 2 | BE, FE | BE-10, FE-9 | IQL | All 11 types work; per space and type; required enforced; the team's listed fields exist after setup |
| U-WIV | Item view: page, panel, modal, layout | 1 | FE | DS-4, FE-5 | WI-07 to 10 | Layout matches the spec section; child table with progress bar such as "21 of 27 done"; empty fields show "Add…" |
| U-MNU | Item "…" menu | 1 | BE, FE | BE-4, FE-5 | | Log work (Phase 2), flag, clone, move, convert, archive, delete, print, copy link work. Archive needs Delete permission; an archived item is restored from its banner; Share copies the link (P-43); no Word or XML export (P-04) |
| WI-04 | Create dialog | 1; 2 for custom | FE, BE | FE-5, FE-9 | | Listed fields present; required marked with red asterisk; required custom fields enforced |
| WI-05 | Create another, toast | 1 | FE | FE-5 | | Dialog stays open when ticked; toast shows linked key |
| WI-06 | Inline create | 1; 2 for sprint, backlog | FE | FE-5, FE-7, FE-10 | | Summary alone creates an item in each listed location |
| WI-07 | Comments | 1 | BE, FE | BE-5, FE-6 | NT-01 | Rich text; edit and delete own; "edited" mark; a mention creates an in-app notification (P-05); a mention in a description notifies the same way (P-54) |
| WI-08 | Attachments | 1 | BE, FE | BE-5, FE-6 | | Drag and drop; over 10 MB rejected with a message; image previews |
| U-WAT | Watchers (P-36) | 1 | BE, FE | BE-4, BE-5, FE-6 | | Creator and anyone who comments become watchers; being assigned doesn't add one; a user can stop watching |
| WI-09 | Links | 1 | BE, FE | BE-5, FE-6 | | All four types; both items show the link with the right wording |
| WI-10 | History | 1 | BE | BE-4, FE-6 | | Each field change records who, when, old, new |
| WI-11 | Bulk edit | 2(i) | BE, FE | BE-14, FE-13 | SE-02, sprints | Operations are status, assignee, sprint, labels, priority and delete only; no bulk Move or Archive (P-56). Each works on up to 1,000 items; permissions are checked per item |

### 4.5 Workflows and columns
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| WF-01 | Categories, final status | 1 | BE, FE | BE-3, FE-4 | | Each status has a category that drives progress and colors. Renaming a status changes neither its category nor its flag. Only a Done-category status can be marked final (P-40). Site admins can create statuses and set the flag, default off; others refused. Changing the flag on a status holding items recalculates at once: items gain or lose resolution, dated at the change, with history logged (P-24) |
| WF-02 | Site statuses (changed by P-23) | 1 | BE | BE-3, BE-8 | | **Reworded:** exactly To Do, In Progress and Done are seeded, one per category, with only Done final. No team statuses. Team set: backlog; its loading is proven by scenario 8 |
| WF-03 | Visual editor and list | 1 | FE, BE | BE-3, FE-4 | | Add statuses and draw transitions in the editor; list view shows the same data; a site admin can build a full workflow without developer help; space admins can't edit workflows (P-41); the seeded default is read-only and can be copied to change (P-42) |
| WF-04 | Transition rules (none seeded, P-26) | 1 | BE, FE | BE-3, FE-4 | | Each condition, validator and post-function tested on fixtures at API level; set-resolution refused on a non-final status (P-21); UI hides disallowed transitions |
| WF-05 | Allow all | 1 | BE, FE | BE-3, FE-4 | | Any status can move to the flagged status; the default workflow uses it for all work types, including bugs (P-22) |
| WF-06 | Scheme, migration | 1 | BE, FE | BE-3, FE-4 | | Each work type can use its own workflow, chosen by space admins from existing workflows (P-41). Publishing a removal requires a mapping; items end in the mapped status with history recorded |
| WF-07 | Columns, hidden statuses | 1 | BE, FE | BE-6, FE-7 | | Item in an unmapped status is absent from the board; status shows in Hidden statuses |
| WF-08 | Configure columns, two modes | 1 | BE, FE | BE-6, FE-7 | | All column operations in both modes; advanced mode changes apply once published; multi-status columns tested on fixtures. Default board has the three P-22 columns. Board administrators add, rename, reorder and delete columns, including To Do, In Progress and Done, directly on the board and from Configure columns (P-61). Adding a column creates a status named after it (category chosen, default In Progress, never final) and copies the workflow into a space-owned one, so no shared workflow is edited (P-62). Deleting a column with tickets in an active sprint warns then allows (P-63). An empty last column, or changing the last column in a running sprint, warns and allows (P-64) |
| WF-09 | Drop zones | 1 | FE | FE-7 | WF-04 | On a multi-status fixture board: zones per allowed status; disallowed columns greyed while dragging |
| WF-10 | WIP limits | 1 | BE, FE | BE-6, FE-7 | | Breach turns header red, move still succeeds |
| WF-11 | Last column complete | 1; 2 for sprint | BE | BE-6, BE-11 | | Phase 2: item in the status mapped to the last column counts as completed in the Complete sprint summary. Sprint report check moves to Phase 3 |

### 4.6 Kanban
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| KB-01 | Tabs | 1 | FE | FE-7 | | With a Kanban board selected, Kanban board and Releases tabs show in place of Backlog and Active sprints (P-03) |
| KB-02 | Toolbar | 1 | FE, BE | FE-7, BE-6 | Group, quick filters | Search, avatars, Filter and Group each change the board. Custom filters are hidden in Phase 1 and return in Phase 2 with board quick filters (SC-19) and the query language (P-44) |
| KB-03 | Default columns, empty state | 1 | FE, DS | DS-6, FE-7 | | Three defaults; empty column shows the exact text and inline create; no Atlassian art |
| KB-04 | Kanban backlog | 1 | BE, FE, DS | DS-6, BE-6, FE-7 | | Setting moves the first column to a Backlog tab, usable in Phase 1 with drag ranking and no sprint controls |
| KB-05 | WIP limits | 1 | | With WF-10 | WF-10 | As WF-10 on a Kanban board |
| KB-06 | Release, sub-filter | 1 | BE, FE | BE-6, FE-7 | Versions | Release moves last-column items to a released version, off board, listed under Releases. Sub-filter hides completed items after N days (default 14), "completed" meaning final status, counted from resolved time (P-20). Only holders of Administer space can Release; others see no Release action and the API refuses (P-46) |
| KB-07 | No estimation settings | 1 | FE | FE-7, FE-12 | | Settings absent on Kanban boards; work can still be logged on items in Phase 2 |

### 4.7 Scrum
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| SC-01 | Backlog toolbar | 2 | FE | DS-7, FE-10 | | Search, avatar filter with "+N", four dropdowns and quick filters narrow the list; no insights toggle (P-02) |
| SC-02 | Sprint header | 2 | FE, BE | BE-11, FE-10 | | Name, dates, count, avatars, three totals by category, action button |
| SC-03 | Sprint menu | 2 | BE, FE | BE-11, FE-10 | | Each listed action works; deleting a sprint returns its items to the backlog |
| SC-04 | Backlog rows | 2 | FE | FE-10 | A-07 | All row elements present; lozenge transitions; key struck through only in a final status (P-18); overdue red, off in a final status (P-17) |
| SC-05 | Drag, multi-select, Move to | 2 | BE, FE | BE-11, FE-10 | Rank | Order persists on reload; Shift and Ctrl/Cmd select; right-click options; keyboard path exists. Moving items between sprints and the backlog needs Manage sprints; reordering within a list needs only edit rights (P-50) |
| SC-06 | Create sprint | 2 | BE, FE | BE-11, FE-10 | | Next name comes from the pattern, e.g. "PTB Sprint 4" |
| SC-07 | Linked sprints | 2 | BE, FE | BE-11, FE-10 | | Shared sprint shows "from <board>" with a link. Manage sprints holders on any sharing board can Start or Complete it; only the owning board edits, reorders or deletes it (P-51) |
| SC-08 | Start sprint | 2 | BE, FE | BE-11, FE-10 | US-07 | Duration presets end on the last working day of the n-th week per the SC-21 working-days setting (P-49; BE-11 reads the setting BE-12 exposes, so BE-11 uses the default Monday to Friday until then); end date stays editable; non-holder of Manage sprints refused |
| SC-09 | Parallel sprints | 2 | BE, FE | BE-11, FE-11 | | Off: a second start refused. On: allowed and a selector appears |
| SC-10 | Board toolbar and menu | 2 | FE | DS-8, FE-11 | | Controls work, including each Group option; no insights or feedback (P-02) |
| SC-11 | Columns | 2 | FE | FE-11 | WF-07 | Headers show name and correct count |
| SC-12 | Cards | 2 | FE | FE-11 | A-08 | All elements; green tick decided by last column alone (P-07); flagged card yellow; warning icon when due today or overdue, off in a final status (P-17); status lozenge on cards only in a multi-status column (P-26, fixture) |
| SC-13 | Card actions | 2 | FE | FE-11 | WF-09 | Drag changes status; click opens side panel |
| SC-14 | Swimlanes | 2 | FE, BE | FE-11, BE-12 | | Collapse; counts; "Unassigned" last |
| SC-15 | Complete: destination | 2 | BE, FE | BE-11, FE-10 | SC-16 | Spec test: 3 open items, "New sprint", gives a new sprint with exactly those 3. Sub-tasks of those items move with them (P-09) |
| SC-16 | Complete: rules (changed by P-09) | 2 | BE | BE-11 | | **Reworded test:** a sub-task is open if not in the board's last column (P-19). A sprint with an open sub-task under a parent in the last column is blocked with a clear message. A sprint whose open sub-tasks all sit under parents not in the last column completes, and those sub-tasks move with their parents. Items count as complete only in the last column. Shared sprint moves only the completing board's items to the chosen sprint |
| SC-17 | Completed sprints kept | 2 | BE | BE-11 | | Closed sprint and its membership remain queryable; list display in Phase 3 |
| SC-18 | General settings | 2 | BE, FE | BE-12, FE-11 | SE-03 | Edit name, admins, filter; invalid IQL refused |
| SC-19 | Columns, swimlanes, quick filters, colours, card layout | 2 | BE, FE | BE-12, FE-11 | | Each setting changes the board; maximum 3 extra card fields |
| SC-20 | Estimation | 2 | BE, FE | BE-12, FE-11 | WI-03 | Each statistic changes totals and cards; time tracking on and off. A new board defaults to original time estimate; story points are selectable (P-52) |
| SC-21 | Working days | 2 | BE, FE | BE-12, FE-11 | | Saved and returned by API; burndown use in Phase 3 |

### 4.8 Time tracking
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| TT-01 | Site settings | 2 | BE, FE | BE-13, FE-12 | | Defaults 8 and 5; changing hours per day changes how "1d" is read |
| TT-02 | Duration format | 1 parser, 2 settings | BE | BE-4, BE-13 | TT-01 | "2w 4d 6h 45m" stores 7,125 minutes under defaults; "3" stores 180 (P-28); invalid text refused |
| TT-03 | Three estimates, bar | 2 | BE, FE | BE-13, FE-12 | | Bar shows logged and remaining with the original marked |
| TT-04 | Log work dialog | 2 | BE, FE | BE-13, FE-12 | | Spec test: "1h 30m" adds 90 to spent, cuts remaining by 90, floor zero |
| TT-05 | Work log record, tab | 2 | BE, FE | BE-13, FE-12 | | Entry reads "<name> logged <duration> · <time ago>" with description, Edit, Delete |
| TT-06 | Edit, delete, history | 2 | BE | BE-13 | US-07 | Own allowed; others' only with permission; changes in history; totals recalculated |
| TT-07 | Roll-up | 2 | BE, FE | BE-13, FE-12 | | Parent shows own time and a separate total including sub-tasks |
| TT-08 | My timesheet (should) | 2 (P-04) | BE, FE | BE-13, FE-12, last | TT-05 | Weekly grid per day and item matches logs; quick add creates a log |

### 4.9 Search
| ID | Requirement | Ph | Owner | Sequence | Depends on | Acceptance check |
|----|-------------|----|-------|----------|------------|------------------|
| SE-01 | Global search | 1 | BE, FE | BE-7, FE-8 | Permissions | Typing PTB-60 jumps to the item; groups shown; recent first; nothing from spaces the user isn't a member of (P-14). A person result opens a small profile card with name, email and time zone; there is no profile page for other users (P-45) |
| SE-02 | Search page | 2(i) | BE, FE | BE-14, FE-13 | SE-03 | Basic and Query modes; configurable columns; sort; inline edit (the backend returns a per-row canEdit flag); detail view; CSV capped at 10,000 rows (P-57). Excel in Phase 3 |
| SE-03 | IQL | 2 | BE | BE-9, BE-10, FE-13 | U-GRP | Table test for each field, operator and function; spec example runs; bad syntax gives a position; permission filtering always on; injection tests pass |
| SE-04 | Saved filters | 2 | BE, FE | BE-9, FE-13 | U-GRP | Sharing levels enforced; starred filters appear in sidebar; a board uses a filter. Deleting a filter is blocked while boards use it (P-58) |
| SE-05 | Subscriptions (should) | Out (P-04) | | Backlog | Email | |

### 4.10 Later phases, recorded for completeness
| ID | Ph | Note |
|----|----|------|
| RP-01 | 3, **in this build (P-68)** | BE-16, DS-11, FE-15. Check: the Reports tab is shown; its summary view opens the report list for the board type, with counts that match a hand count |
| RP-02 | 3, **in this build, first (P-68)** | BE-16, FE-15. Scrum reports, in the board's estimation statistic (P-71), with mid-sprint scope changes shown (P-75). Check: on seed data each of burndown, burnup, sprint report, velocity, epic burndown, release burndown and version report matches a hand calculation; "done" is a final status dated by resolved time (P-70, P-20); the burndown honours the SC-21 working days; the sprint report and the SC-17 completed-sprints list include closed sprints and their membership; the WF-08/11 check through the sprint report passes |
| RP-03 | 3, **in this build, second (P-68)** | BE-16, FE-15. Shown on Scrum and Kanban boards; RP-02 on Scrum boards only (P-74). Cumulative flow, control chart, created vs resolved, average age, time tracking, user workload, pie chart. Check: each matches a hand count on seed data; permissions filter every report |
| RP-04 | 3, **in this build (P-69)** | BE-17, FE-16. Check: a user creates several personal dashboards, marks one as default (shown on For you, P-73),  adds, moves and removes gadgets, shares one view-only with a group or a space (only members see it; they cannot edit), and sees Dashboards in the sidebar; gadget data respects the viewer's permissions |
| RP-05 | 3, **in this build (P-68)** | BE-16, FE-15, FE-16. Check: every chart segment opens its work items, and the count matches |
| NT-01 | **1, in this build (P-05)** | BE-5, DS-2, FE-6. Check: unread count, Direct and Watching tabs, mark read and mark all read; mention, assignment and watched-item events appear |
| NT-02 | 4; **email part in this build (P-84 to P-87)** | BE-18, DS-12. Only "assigned to me" emails by default (P-86). Per-user preferences and space notification settings stay in the backlog |
| NT-03 | 4 | Out. Notification schemes and per-user opt-out stay in the backlog (P-84) |
| NT-04 | 4, should | Out |
| AU-01, AU-02, AU-03 | 4 | Out |
| IN-01, IN-02 | 4 | Out |
| IN-03 | **2, in this build (P-04)** | BE-14, FE-13. Check: link added and listed under "Linked pages" |
| IN-04 | 4; **final cut-over step (P-90)** | Built only after all features are built and tested; one-time, no sync (P-10) |
| IN-05 | 4 | Out |

### 4.11 Non-functional requirements (section 15; applied as P-12)
| ID | Area | Owner | Sequence | Acceptance check |
|----|------|-------|----------|------------------|
| N-SCALE | Scale | BE, QA | BE-15, QA-5 | Tested at 100,000 items; proof at full scale deferred (P-12) |
| N-PERF | Performance | BE, FE, QA | BE-15, FE-14, QA-5 | p95 page load under 2 s; drag under 300 ms; search under 1 s at 100,000 items |
| N-LIVE | Live updates | BE, FE | BE-6, FE-7, then all boards | A second browser sees a change within 5 s on board, backlog and item view |
| N-SEC | Security, minus SSO | BE, QA | BE-0 onward, QA-5 | bcrypt or argon2; permission test on each API; OWASP Top 10 review; 8 h idle timeout; HTTPS at deployment |
| N-AUDIT | Audit | BE | BE-0 onward | Changes to items, permissions, workflows and users logged with who and when; 3-year retention deferred (P-12) |
| N-DATA | Backups, hosting | PM | Before pilot (P-11) | Deferred (P-12). A test deployment exists (P-92: Vercel, Render, Neon, demo data only); production hosting is still P-11 |
| N-A11Y | WCAG 2.1 AA | DS, FE, QA | DS-0 onward, FE-14, QA-5 | Keyboard use everywhere, including board drag; focus visible; labels; 4.5:1 contrast. Automated scan plus manual pass |
| N-BROWSER | Browsers, tablet | FE, QA | FE-14, QA-5 | Latest two Chrome, Edge, Firefox, Safari; usable at 768 px |
| N-KEYS | Shortcuts | FE | FE-1 onward | All eight listed shortcuts work and do not fire inside text inputs |
| N-TZ | Time zones | BE, FE | BE-0 onward | Stored in UTC, shown in user's zone; due dates do not shift between zones |
| N-I18N | Localization | FE | FE-0 onward | English (US); no hard-coded strings in components |
| U-SBS | Side-by-side review | QA, PO reviewer | QA-2, QA-4 | **Limited by P-01:** no live reference. The named reviewer signs off 9 screens against the spec and public docs, from their own knowledge of Jira; expect correction rounds |

## 5. Technical notes

### 5.1 Reuse of existing drafts
- Keep: root workspaces, `docker-compose.yml`, `.env.example`, `client/` scaffold and dependencies, logo files.
- Replace: `server/package.json` (Express). `server/src/db.ts` and `migrate.ts` are BE's call.
- Treat `server/src/schema.sql` as a starting point. It reflects choices the PO has not reviewed.
- Reuse `server/src/util.ts` after fixing the known defect: `rankBetween('a', 'a0')` returns `a0i`, which sorts after the upper bound. It was checked by running a copy of the function. Midpoints it generates itself don't end in "0", so this only arises with ranks from elsewhere, such as seed or import data. BE to fix and test.

### 5.2 Sequence risk: board filters before the query language
Phase 1 Kanban boards need filters, but IQL is Phase 2. BE-6 stores board filters as IQL text from day one, running a small subset (space, type, status, assignee, labels, AND, ORDER BY). BE-11 and BE-12 (Scrum boards and settings) use that same minimal filter and no longer wait on BE-9 (P-59). BE-9 later replaces it with the full engine and no data change; the BE-9 acceptance tests must re-run the Scrum board filters. IQL remains the top risk of the remaining Phase 2 work.

### 5.3 Draft schema gaps for BE-0
- `spaces.type` assumes one type per space; P-03 puts type on the board. The space template only picks the first board.
- Final status (P-07, P-21): `statuses.is_final`, added in BE-0. BE-3 ties resolution to it. The column is `NOT NULL` with no stated default in `0001_baseline.sql`; BE-3 adds a default of false (P-21).
- No groups or group membership; filter sharing lacks group (P-13).
- No notifications table (P-05).
- No linked pages (IN-03).
- No product name setting (P-16).
- User preferences: table added in BE-0; API in BE-1R (SP-05, NV-02).
- No board administrators (SC-18), swimlane config, card colours and card layout (SC-19), working days (SC-21), or linked sprints (SC-07).
- Numeric custom field missing from `estimation_statistic` (SC-20).
- No archive marker on work items (item menu).
- No fields per work type "screen" or order beyond custom field contexts (U-SET).
- Priority icons absent; no resolution list.
- Labels are an array where section 14 implies a link table. Autocomplete and IQL still work; BE decides.
- Per-space `space_permissions` rather than named schemes (A-05).

### 5.4 First to slip if the build runs long
These are large and little used in JIP, so they are sequenced late within their phase: the visual canvas of the workflow editor (list view first, which is not trimmable; see 5.6), SC-07 linked sprints, SC-19 card colours, IQL `WAS` and `CHANGED`. The PM will bring any trim to the PO; none is dropped without a decision.

### 5.5 Engineering defaults (no PO decision needed)
- Query builder with versioned SQL migrations, chosen by BE because IQL produces dynamic SQL.
- Cookie sessions, argon2 or bcrypt.
- Attachments on local disk behind a storage interface.
- Live updates over server-sent events with Postgres `LISTEN/NOTIFY`, with no Redis unless tests show a need.
- Postgres full-text search, no OpenSearch.
- Own component set on accessible headless primitives; Atlassian Design System packages not used, avoiding the licence question.
- Server-side HTML sanitising of descriptions and comments (P-12).
- A minimal /spaces/KEY placeholder page stands in until the board lands (P-55).
- Inline cell edit in the search page uses a backend per-row `canEdit` flag.
- Agent models: project manager on Haiku, others on Sonnet (P-65).
- Vitest for unit, supertest for API, Playwright for end-to-end.

### 5.6 Critical admin paths (P-23)
Confirmed **in scope for this build, Phase 1**. Since nothing team-specific is seeded, these are the only way the team's setup gets loaded, so they cannot slip past Gate 1.

| Path | Requirements | Packages | Status in plan before this change |
|------|--------------|----------|----------------------------------|
| Create and edit statuses, set category | WF-01, WF-02, US-05 | BE-3, DS-5, FE-4 | **Gap: API implied, no screen in any package. Added.** |
| Mark a status final | P-21 | BE-3, DS-5, FE-4 | **Same gap. Added.** |
| Edit workflows; assign per work type; migrate items | WF-03 to WF-06 | BE-3, DS-5, FE-4 | In |
| Configure columns, advanced mode | WF-07, WF-08 | BE-6, DS-5, FE-7 | In |

Scenario 8 in section 7 proves them together at Gate 1. Loading the team's real setup through these paths is a precondition of the pilot (P-25). Editing a board's columns must also work for Scrum boards in Phase 2 (FE-11).

## 6. Working agreement

### 6.1 API contract (BE owns, FE consumes)
- **Artefact:** `docs/api/openapi.yaml`, OpenAPI 3.1, generated from NestJS decorators and saved to that path by a script.
- **Contract first:** before implementing a package, BE publishes its endpoints with schemas and examples. FE may mock from it right away.
- **Types:** FE generates `client/src/api/schema.d.ts` with `openapi-typescript`. Nobody edits it by hand or hand-writes API types.
- **Changes:** BE records each change in `docs/api/CHANGELOG.md`, marking breaking ones and naming the affected FE package. Breaking changes need FE's acknowledgement first.
- **Conventions, set in BE-0:** one error shape (`code`, `message`, field errors); cursor pagination on lists; UTC ISO 8601 timestamps; date-only `YYYY-MM-DD`; durations in minutes in the API, text parsing on request where the field is user-typed; 403 and 404 distinct, with 404 for items the user may not know exist.
- **Disagreement:** the contract wins until changed. FE reports mismatches as defects against BE.

### 6.2 Design to frontend (DS owns, FE consumes)
- `docs/design/tokens.json`: the single source of tokens. FE converts it to CSS variables and uses no raw colours.
- `docs/design/components.md`: components, variants, states, keyboard behaviour.
- `docs/design/screens/<screen>.md`: one per screen with layout measurements, all states (loading, empty, error, permission denied), interactions, and Requirement IDs. Static HTML mockups go in `docs/design/mockups/`.
- `docs/design/copy.md`: exact labels. FE moves them into `client/src/i18n/en-US.json`.
- Spec page 4 holds a shell image; DS should look at the rendered PDF page, not the extracted text.
- A screen spec is complete only when marked **Ready** at the top. FE doesn't build from drafts. FE raises gaps with DS directly; product questions go to the PM.
- DS reviews each built screen against its spec before QA gets it.

### 6.3 Defects (QA owns, in `docs/DEFECTS.md`)
Each entry: ID (DEF-001...), title, severity, owner role, requirement ID, work package, steps from seeded data, expected (quoting the requirement), actual, evidence in `docs/defects/`, status.

| Severity | Meaning | Gate |
|----------|---------|------|
| S1 | Data loss, security or permission breach, or app unusable | Blocks |
| S2 | A requirement fails with no workaround | Blocks |
| S3 | A requirement fails with a workaround, or a clear visual mismatch | PO decides at gate |
| S4 | Minor polish | Does not block |

Statuses: Open, Fixing, Ready to retest, Closed, Needs PO. Only QA closes a defect. When a requirement is itself unclear, QA marks it Needs PO, and the PM adds it to DECISIONS.md.

### 6.4 Definition of done, and escalation
A package is done when its acceptance checks in section 4 pass, its tests are in the suite, API docs and copy are current, and no S1 or S2 is open against it.

Anyone reaching a product question stops and tells the PM, who takes it to the PO and records the answer. Nobody settles one in code.

**Version control (P-G):** local git, no remote. The orchestrator commits per work package; agents don't run git. Agents run sequentially where they touch the same files, so packages that share files must not overlap.

## 7. Seed data and scenarios from JIP

Owned by BE (BE-8, BE-15); QA reviews and uses the same data. People, customers and option values are fictional (P-15). Statuses, workflow and columns are Jira's defaults (P-22): To Do, In Progress, Done, any to any, for all work types; only Done is final.

- **Space PTB**, with a Scrum board (from BE-15) and a Kanban board with different filters (P-03). A second space for permission isolation tests.
- **People:** a site admin, a space admin, Developers, QA, SME and a Viewer, added by role; one deactivated user with history.
- **Work types:** Epic, Story, Task, Bug, Sub-task, Dev Task, UAT-Bug, PROD-Bug. Description template: Description, then Expected outcome.
- **Hierarchy:** an epic with a progress bar reading 21 of 27 done; stories and bugs with sub-tasks.
- **Sprints:** one-week sprints; a closed sprint; "Sprint 3 · 26 Oct – 30 Oct" active with 87 items; a parallel active sprint; a future sprint.
- **Backlog:** undated, blocked or low-priority items, showing that a due date alone does not bring in an item (D-04).
- **Statuses:** items in all three default statuses. No team statuses and no Hold (P-22). Blocked work is shown by the Flagged field.
- **Cards:** overdue, due today, on time, flagged, cost-savings label.
- **Work logs:** daily entries such as "2h 30m", at least one over its estimate, some people with gaps.
- **Custom fields:** all from WI-03, filled in; test cycle counts on QA work.
- **Incomplete tickets:** missing description, estimate or due date, as the future dashboard would flag them.
- **Kanban:** quick requests, grouped by assignee.

**Scenario tests (QA-4):**
1. Plan a sprint: drag dated items in, leave the rest, start it.
2. Daily work: move a card from To Do through In Progress to Done, log time, comment with a mention. The resolution appears on Done and clears if reopened.
3. Bug found in UAT: raise a UAT-Bug linked to the story.
4. Complete a sprint with unfinished work, moving it and its sub-tasks to the next sprint; then try with an open sub-task under a parent in the last column, which is blocked (P-09).
5. Run two sprints in parallel.
6. Request arrives on Kanban, is picked up, done, released.
7. Admin adds a person with a role, and that person sees only what the role allows; a non-member can't see the space (P-14).
8. **Admin setup rehearsal (Gate 1).** Using only the admin screens and no developer help, load the 27 reference statuses from DECISIONS.md, mark Deployed and Closed final, build a workflow, set it on a work type, migrate existing items, and configure multi-status columns. Then check drop zones, card lozenges, and no resolution at QA Pass. Run on a scratch database, never the seed.

### 7.1 Test fixtures (QA-1, owned by QA)
Multi-status columns, hidden statuses, non-final Done-category statuses, restricted transitions and required-field validators are not in the seed. They are tested with fixtures under `server/test/fixtures/` and end-to-end setup steps, which the seed command must never load. The P-06 list may supply the names; nothing may be taken as confirmed team process.

## 8. Assumptions

The PO did not overrule these, so they stand as the baseline. They can still be changed.

| ID | Assumption |
|----|------------|
| A-01 | Accounts are created by site admins; no self sign-up. |
| A-02 | No "forgot password" by email in this build, as email is Phase 4. An admin resets it, which forces a change at next sign-in (P-30). |
| A-03 | Only site admins create spaces. The spec doesn't say. |
| A-04 | A site admin can open any space. Confirmed by P-14. |
| A-05 | Each space gets its own copy of a site default permission scheme; shared named schemes are not built. |
| A-06 | Sub-tasks inherit their parent's sprint. Epics are not placed in sprints. |
| A-07 | The backlog follows rank, set by drag and drop. "Ranked by priority" means the team keeps it so by hand, as in Jira. New items go to the bottom. |
| A-08 | One overdue rule everywhere: red warning when due today or earlier (SC-12, JIP), off in a final status (P-17). |
| A-09 | Resolution values: Done (set automatically on entering a final status), plus Won't Do and Duplicate, selected through a transition into a final status (P-07, P-21). |
| A-10 | Deleting a comment follows the owner-only rule, plus space Administrators. |
| A-11 | Sprint start default is one week (JIP), and the name pattern is "<Space> Sprint N". |
| A-12 | Parallel sprints are a site setting per SC-09, and on in seed data since the team uses them. |
| A-13 | The P-26 status lozenge also applies to Kanban cards, which share the card design. |
