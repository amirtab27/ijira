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
| US-01, P-30 | Forced password change after create and reset | same, `@BE-1R` | Pending BE-1R (skipped on baseline, passes on HEAD) |
| US-02 | Password change and reset, sessions ended, deactivate and reactivate, delete | same | Done |
| US-02, P-29, P-38 | Anonymise on delete, identifiers cleared and reusable | same, `@BE-1R` | Pending BE-1R |
| US-03 | Defaults, self-edit, validation | same | Done |
| US-03, P-31 | Email, employee ID, capacity admin-only | same, `@BE-1R` | Pending BE-1R |
| US-04 | Last sign-in stamped and listed; paging, filter, wildcards, cursor | same | Done |
| US-05, P-33 | 403 on each site-admin API; role change live; last admin guard; race of two admins | same | Done |
| N-SEC | Deny by default for every contract operation; forged cookie; 8 h idle; token and password hashed; no hash in responses; reset leaves no secret in the audit log | `api/be0-foundation`, `be1-auth-users` | Done |
| US-06, US-07 | Role matrix: 11 permissions by 3 default roles against the spec table | `api` | Pending BE-2 landing |
| U-GRP | User groups | `api` | Pending BE-9 |

### 3.3 Spaces to workflows (4.3, 4.5)
| ID | Check | Status |
|----|-------|--------|
| SP-01 to SP-03, U-DIR, U-SET | Key rules, defaults, archive, members-only visibility, site-admin-only archive (P-14, P-39) | Pending BE-2 |
| WF-01 to WF-04, P-21, P-24, P-40 to P-42 | Final flag, Done-category only, recalculation on flag change with history, read-only default workflow, per-type choice, space admins cannot edit | Pending BE-3 |
| Scenario 8 (admin setup rehearsal) | UI | Pending FE-4, QA-2 |

### 3.4 Later packages
Work items, boards, search, For you, Summary, Release (P-46), board delete (P-37, P-47) wait for BE-4 to BE-7. Phase 2 (QA-3 to QA-5) is out of the current slice.

## 4. Gates
- QA-1 per package: the table rows turn from Pending to Done as each package lands. Re-run `QA_SERVER=worktree` when the orchestrator says a package is ready, then against the new commit with `QA_REF`.
- QA-2 Gate 1: scenarios 1 to 8 (PLAN.md 7), side-by-side review (needs the named reviewer), BR-03 audit, a full axe pass per screen.

## 5. Latest results
See the tester's report and `docs/DEFECTS.md`. Results at 2026-11-02: delivered baseline (18cfdc3) 55 passed, 3 skipped as expected-pending, 0 failed; WIP commit (51eda51) 58 passed, 0 skipped, 0 failed.
