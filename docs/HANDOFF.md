# iJIRA handoff, 2026-11-02

The first agent team (on Opus) stopped at a usage limit mid-work and is retired (D-07). New agents on Sonnet pick up from here. Read this, then docs/PLAN.md and docs/DECISIONS.md.

## Done and committed

| Package | What exists |
|---------|-------------|
| Plan | PLAN.md (traceability, work packages, working agreement), DECISIONS.md (D-01 to D-07, P-01 to P-59), BACKLOG.md |
| BE-0 | NestJS server, forward-only SQL migrations, error format, audit log, auth guard, OpenAPI pipeline (`npm run openapi`, `openapi:check`), product name setting, rank helper |
| BE-1 | Sign-in, sessions (8 h idle), users, profile, site roles. Superseded in part by BE-1R below. |
| DS-0 to DS-6 | Tokens, components, copy, and Ready screen specs in docs/design/screens/: shell, sign-in, For you, directory, tab bar, notifications, user admin, profile, create space, space settings, work item view, create dialog, status admin, workflow admin, migration mapping, configure columns, Kanban board, release, board admin, Summary tab, global search |
| FE-0 | Client scaffold, generated tokens and API types (`npm run gen`, `gen:check`), strings, formatters, 28 components with tests, `/dev/components` preview |

## In progress

Committed: BE-1R to BE-6, BE-9 (98c4313), on-board column editing, search page, saved filters and user groups admin (de242e9), and the query editor, filters UI, column-created statuses and extra test coverage (a553256). Run tests first and treat failures as unfinished work.

| Package | Owner | State |
|---------|-------|-------|
| BE-10, BE-14, BE-15 | backend | Remaining. |
| FE-9, FE-13 | frontend | Remaining; FE-13 partly landed (search page, query editor, filters, groups admin). |
| FE-14 | frontend | Pending, after the above. |
| Gate 1 | tester, PM | Pending: QA-2 report on the P-60 scope. |

P-44 to P-65 are reflected in PLAN.md. P-61 to P-64 change column editing (BE-6, FE-7, WF-08).

## Next, in order (P-59: Scrum first)

1. **Backend:** BE-6, BE-11, BE-12, BE-13, then BE-7, BE-8, BE-9, BE-10, BE-14, BE-15. BE-11 and BE-12 use BE-6's minimal board filter, not IQL.
2. **Frontend:** FE-4, FE-5, FE-7, FE-10, FE-11, FE-12, then FE-6, FE-8, FE-9, FE-13, FE-14.
3. **Designer:** remaining screens; Scrum and time specs (DS-7 to DS-9) are done.
4. **Tester:** finish QA-1, then QA-2 against the Gate 1 scope (P-60).
5. **Gates (P-60):** Gate 1 is Kanban, Scrum, time tracking and scenario 8; Gate 2 is everything else, then NFR and regression.

## Ways of working

- The user is the Product Owner and decides every product question. Agents report questions to the orchestrator, who asks the PO; agents never decide them. Engineering choices with conventional defaults are the agent's, noted in its report.
- File ownership: backend `server/`, `docs/api/`; frontend `client/`; designer `docs/design/`; tester `e2e/`, `docs/qa/`, `docs/DEFECTS.md`; project manager `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`.
- Only the orchestrator commits. Stop any server you start by its own PID. Postgres runs in Docker at 127.0.0.1:5433.
- Still outstanding from the PO: a named side-by-side reviewer (by QA-2), a high-resolution Integra logo, *Jira: Overview*, hosting and SSO before the pilot, and the team's real statuses and workflows before the pilot (P-25).
