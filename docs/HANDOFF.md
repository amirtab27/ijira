# iJIRA handoff, 2026-11-02

The first agent team (on Opus) stopped at a usage limit mid-work and is retired (D-07). New agents on Sonnet pick up from here. Read this, then docs/PLAN.md and docs/DECISIONS.md.

## Done and committed

| Package | What exists |
|---------|-------------|
| Plan | PLAN.md (traceability, work packages, working agreement), DECISIONS.md (D-01 to D-07, P-01 to P-48), BACKLOG.md |
| BE-0 | NestJS server, forward-only SQL migrations, error format, audit log, auth guard, OpenAPI pipeline (`npm run openapi`, `openapi:check`), product name setting, rank helper |
| BE-1 | Sign-in, sessions (8 h idle), users, profile, site roles. Superseded in part by BE-1R below. |
| DS-0 to DS-6 | Tokens, components, copy, and Ready screen specs in docs/design/screens/: shell, sign-in, For you, directory, tab bar, notifications, user admin, profile, create space, space settings, work item view, create dialog, status admin, workflow admin, migration mapping, configure columns, Kanban board, release, board admin, Summary tab, global search |
| FE-0 | Client scaffold, generated tokens and API types (`npm run gen`, `gen:check`), strings, formatters, 28 components with tests, `/dev/components` preview |

## In progress, uncommitted work saved in a WIP commit

The agents stopped mid-edit. Server and client both typecheck clean; **test suites were not run** after the stop. Whoever picks up a package must run its tests first and treat failures as unfinished work, not defects.

| Package | Owner | State |
|---------|-------|-------|
| BE-1R | backend | Migration `0003_users_rework.sql`, users and auth changes: anonymised delete (P-29, P-38), forced password change for resets and new accounts (P-30), admin-only email, employee ID and capacity (P-31). Completeness unknown. |
| BE-2, BE-3 | backend | Migration `0004_spaces_workflows.sql`, `server/src/spaces/`, `server/src/workflows/`, tests `spaces.test.ts`, `workflows.test.ts`. Was writing spaces DTOs when it stopped. Must apply P-21, P-24, P-37, P-39 to P-42. |
| FE-1 | frontend | `client/src/shell/`, `client/src/pages/` (sign-in, new password, For you), `client/src/app/`. Was also folding in the designer's FE-0 review changes (copy.md section 10, new token names). |
| QA-0, QA-1 | tester | `e2e/` workspace (Playwright and API harness), root package.json scripts. Was writing BE-0 foundation tests. docs/qa/ is empty and docs/DEFECTS.md has no defects logged yet. |
| PLAN.md update | project manager | P-44 to P-48 are in DECISIONS.md but not yet in PLAN.md: reword the KB-02 Phase 1 check, and note SE-01 profile card, KB-06 permission, P-47, P-48. |
| DS-7 | designer | Not started. |

## Next, in order

1. **Project manager:** reflect P-44 to P-48 in PLAN.md.
2. **Backend:** finish BE-1R, then BE-2 and BE-3; run tests and `openapi:check`. Then BE-4 onward per PLAN.md, with the duration parser in BE-4.
3. **Frontend:** regenerate API types, finish FE-1, then FE-2 onward.
4. **Designer:** DS-7 onward.
5. **Tester:** finish QA-0, then QA-1 against BE-1R, BE-2, BE-3 and FE-1 once they land.

## Ways of working

- The user is the Product Owner and decides every product question. Agents report questions to the orchestrator, who asks the PO; agents never decide them. Engineering choices with conventional defaults are the agent's, noted in its report.
- File ownership: backend `server/`, `docs/api/`; frontend `client/`; designer `docs/design/`; tester `e2e/`, `docs/qa/`, `docs/DEFECTS.md`; project manager `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`.
- Only the orchestrator commits. Stop any server you start by its own PID. Postgres runs in Docker at 127.0.0.1:5433.
- Still outstanding from the PO: a named side-by-side reviewer (by QA-2), a high-resolution Integra logo, *Jira: Overview*, hosting and SSO before the pilot, and the team's real statuses and workflows before the pilot (P-25).
