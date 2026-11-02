# iJIRA handoff, 2026-11-02

The first agent team (on Opus) stopped at a usage limit mid-work and is retired (D-07). New agents on Sonnet pick up from here. Read this, then docs/PLAN.md and docs/DECISIONS.md.

## Done and committed

| Package | What exists |
|---------|-------------|
| Plan | PLAN.md (traceability, work packages, working agreement), DECISIONS.md (D-01 to D-07, P-01 to P-58), BACKLOG.md |
| BE-0 | NestJS server, forward-only SQL migrations, error format, audit log, auth guard, OpenAPI pipeline (`npm run openapi`, `openapi:check`), product name setting, rank helper |
| BE-1 | Sign-in, sessions (8 h idle), users, profile, site roles. Superseded in part by BE-1R below. |
| DS-0 to DS-6 | Tokens, components, copy, and Ready screen specs in docs/design/screens/: shell, sign-in, For you, directory, tab bar, notifications, user admin, profile, create space, space settings, work item view, create dialog, status admin, workflow admin, migration mapping, configure columns, Kanban board, release, board admin, Summary tab, global search |
| FE-0 | Client scaffold, generated tokens and API types (`npm run gen`, `gen:check`), strings, formatters, 28 components with tests, `/dev/components` preview |

## In progress

Committed: BE-4, BE-5, FE-2, FE-3, DS-8 to DS-10 and QA-0 (latest 15307b5, 4e0ba87). Uncommitted: tester's e2e specs for BE-2 and BE-3. Run tests first and treat failures as unfinished work.

| Package | Owner | State |
|---------|-------|-------|
| BE-6 | backend | Starting. |
| FE-4 | frontend | Starting. |
| QA-1 | tester | Running against BE-1R to BE-3 and FE-1; specs uncommitted. |
| DS-11 onward | designer | Next. |

P-44 to P-58 are reflected in PLAN.md. P-53 to P-56 touch work items and bulk edit (BE-4, FE-5, BE-14); P-58 touches saved filters and groups (BE-9).

## Next, in order

1. **Backend:** BE-6, then BE-7 onward per PLAN.md; run tests and `openapi:check`.
2. **Frontend:** FE-4, then FE-5 onward.
3. **Designer:** DS-11 onward.
4. **Tester:** finish QA-1, then QA-2 as packages land.

## Ways of working

- The user is the Product Owner and decides every product question. Agents report questions to the orchestrator, who asks the PO; agents never decide them. Engineering choices with conventional defaults are the agent's, noted in its report.
- File ownership: backend `server/`, `docs/api/`; frontend `client/`; designer `docs/design/`; tester `e2e/`, `docs/qa/`, `docs/DEFECTS.md`; project manager `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`.
- Only the orchestrator commits. Stop any server you start by its own PID. Postgres runs in Docker at 127.0.0.1:5433.
- Still outstanding from the PO: a named side-by-side reviewer (by QA-2), a high-resolution Integra logo, *Jira: Overview*, hosting and SSO before the pilot, and the team's real statuses and workflows before the pilot (P-25).
