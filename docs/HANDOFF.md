# iJIRA handoff, 2026-11-10

Read this, then docs/PLAN.md and docs/DECISIONS.md. To run the app, see **docs/RUN.md** (Postgres in Docker at 127.0.0.1:5433, migrate, seed, admin bootstrap).

## What exists, built and committed

- Plan and decisions: PLAN.md, DECISIONS.md (D-01 to D-07, P-01 to P-67), BACKLOG.md. Test plan in docs/qa/test-plan.md, defects in docs/DEFECTS.md.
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
- **Hosting and SSO** before the pilot (P-11); NFR proof at full scale deferred (P-12).
- **Phases 3 and 4** (reports, email, automation, integrations, Jira importer, dark theme) are in BACKLOG.md, with a P-62 follow-up on workflow propagation.

## Open PO inputs

A named side-by-side reviewer, a high-resolution Integra logo, *Jira: Overview*, hosting and SSO, and the team's real statuses and workflows before the pilot. No product decisions are pending.

## Ways of working

- The user is the Product Owner and decides every product question. Agents report questions to the orchestrator, who asks the PO; agents never decide them.
- File ownership: backend `server/`, `docs/api/`; frontend `client/`; designer `docs/design/`; tester `e2e/`, `docs/qa/`, `docs/DEFECTS.md`; project manager `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`, `docs/HANDOFF.md`.
- Only the orchestrator commits. Stop any server you start by its own PID. Models per P-65.
