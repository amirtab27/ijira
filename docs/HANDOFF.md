# iJIRA handoff, 2026-11-17

Read this, then docs/PLAN.md and docs/DECISIONS.md. To run the app, see **docs/RUN.md** (Postgres in Docker at 127.0.0.1:5433, migrate, seed, admin bootstrap).

## What exists, built and committed

- Plan and decisions: PLAN.md, DECISIONS.md (D-01 to D-07, P-01 to P-92), BACKLOG.md. Test plan in docs/qa/test-plan.md, defects in docs/DEFECTS.md.
- Backend BE-0 to BE-15: accounts and roles, spaces, workflows, work items, collaboration, Kanban and Scrum boards, sprints, time tracking, search, For you, Summary, the query language, saved filters, groups, custom fields, bulk edit, CSV, hardening and the run guide. OpenAPI in docs/api/.
- Frontend FE-0 to FE-14, first pass.
- Design DS-0 to DS-10 in docs/design/.
- Tests: QA-0 harness in `e2e/`, QA-1 Phase 1 API and permission tests.

## In progress now

Frontend, backend and tester are on a final fix-and-finish pass. The latest commit is a WIP saved at a usage limit, so run tests first and treat failures as unfinished work.

## Unfinished or deferred

- **Gate 1** (Kanban, Scrum, time tracking, scenario 8; P-60) and **Gate 2** (search, For you, comments UI, IQL, custom fields, search page, bulk edit, CSV, then NFR and regression): QA reports and PO sign-off pending. Tester owns QA-2 to QA-5.
- **Side-by-side review** needs a named reviewer.
- **Real team statuses, workflows and custom-field options** load later through the admin screens (P-23, P-25); the seed uses fictional data and placeholder options.
- **Production hosting** before the pilot (P-11); SSO is now in this build (P-89); NFR proof at full scale deferred (P-12).
- **Phase 3 reports and dashboards are now in scope (P-68 to P-77)** and not started: BE-16 (reports API), BE-17 (dashboards API), DS-11, FE-15, FE-16, QA-6 (Gate 3), in that dependency order, Scrum reports (RP-02) first. Reports count done as a final status (P-70). Dashboards are personal, shareable with a group or a space (P-69). Phase 4 (email, automation, integrations, Jira importer, dark theme), Excel export and the D-05 team dashboard stay in BACKLOG.md, with a P-62 follow-up on workflow propagation.

## Phase 3 decisions (P-68 to P-83)

Reports follow each board's estimation statistic (P-71) and show mid-sprint scope change (P-75); visible to members who can browse, Scrum boards RP-02 and RP-03, Kanban RP-03 only (P-74). Dashboards: several per user, view-only sharing, a default shown on For you (P-73), six first gadgets (P-72). Excel stays in the backlog (P-76). BE-16 adds demo history to the seed, with no backfill (P-77). Reports follow the final flag with an information banner (P-78); version report is this board only (P-79); default dashboard is the first For you tab and viewers can copy a shared one (P-80); dashboard defaults per P-81; no By column in Scope changes (P-82); cumulative flow uses current columns with a note (P-83).

**Known limits (Phase 3):** the Time tracking report has no sprint or version scope and no sub-task roll-up (TT-07); a status or version renamed before migration 0016 can't be matched in older history; on a weekend the demo seed's burndown has little to draw, so seed on a weekday.

## Email notifications (P-84 to P-87)

Not started: BE-18 (sending, queue, SMTP settings), DS-12 (email content), QA-7. No screen is needed, so no FE package (no preferences screen, P-84). Demo uses a local test inbox. **Flag for the PO: by default only "assigned to me" sends an email (P-86). This is narrower than the backlog's NT-02 implies**; mentions, watched-item comments and status or due-date changes do not email until the PO widens it. Unsubscribe link: not needed for internal mail with no preferences screen; the SMTP settings are the on/off switch (no host set means no email). Open questions for the PO: see the list below.

**Questions for the PO (email, not decided):**
1. Sender name and address, and a reply-to (recommend a no-reply address on the team's domain).
2. How much item content goes in the email: key, title, who assigned and link only (recommend), or also a description excerpt.
3. "Assigned to me": also when an item is created already assigned to you, and when it is assigned to you by a bulk edit (recommend yes to both); an email when you are unassigned (recommend no).
4. Grouping delay length (recommend 60 seconds).
5. Plain text only, or HTML as well (recommend both).
6. Whether a site admin needs an on/off switch in the app beyond the SMTP environment setting (recommend no).

## Intern, SSO and importer (P-88 to P-91)

- An intern joins. Week one: manual testing on https://ijira.vercel.app; defects go to GitHub Issues on amirtab27/ijira, not docs/DEFECTS.md (P-88). Triage must now read both.
- Then the intern builds Entra ID SSO (BE-19, P-89). Four PO questions are open in docs/intern-brief.md: how people are matched, automatic account creation, whether password sign-in stays, and who can use it.
- Rules in CONTRIBUTING.md (P-91): the intern owns `server/src/sso/`, `server/src/auth/` and the sign-in page; migrations 0019 to 0029 are the PO's, 0030 to 0039 the intern's; changes go through pull requests on branches.
- The Jira importer (IN-04, BE-20) waits until everything else is built and tested, as the final cut-over step (P-90).

## Hosting

**Test deployment (P-92), not the P-11 production hosting decision:** web app on Vercel at https://ijira.vercel.app; API on Render's free plan in Singapore at https://ijira-api.onrender.com; database on Neon in Singapore, created through Vercel, demo data only. Repository amirtab27/ijira, private. Production hosting is still open (P-11).

## Open PO inputs

A named side-by-side reviewer, a high-resolution Integra logo, *Jira: Overview*, production hosting, the four SSO questions (docs/intern-brief.md), and the team's real statuses and workflows before the pilot. 

## Ways of working

- The user is the Product Owner and decides every product question. Agents report questions to the orchestrator, who asks the PO; agents never decide them.
- File ownership: backend `server/`, `docs/api/`; frontend `client/`; designer `docs/design/`; tester `e2e/`, `docs/qa/`, `docs/DEFECTS.md`; project manager `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`, `docs/HANDOFF.md`.
- Only the orchestrator commits, except the intern, who works through pull requests on branches (P-91). Stop any server you start by its own PID. Models per P-65.
