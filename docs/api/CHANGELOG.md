# iJIRA API changelog

Owned by BE, read by FE (PLAN.md section 6.1). The newest entry comes first. Every contract change gets an entry, and breaking ones are marked and name the affected FE package.

Each entry ends with the line `Contract: <hash>`, which `npm run openapi` prints. `npm run openapi:check` and `npm test` fail if `openapi.yaml` is out of date or the current contract has no entry.

## 0.3.0 (BE-1R, BE-2, BE-3)

Mostly additions. Breaking changes are marked. For FE-1 to FE-4.

BE-1R
- **Breaking (FE-1):** `UserDto.username` and `email` can be null, and `UserDto.displayName` is "Former user", for a deleted user (P-29, P-38). `DELETE /api/v1/users/{id}` now anonymises the row and frees the username and email for reuse.
- **Breaking (FE-1):** `UserDto.passwordChangeRequired` is `null`, `new_account` or `reset` (P-30). While set, every call except `GET/PATCH /me`, `POST /me/password` and sign-out answers 403, code `PASSWORD_CHANGE_REQUIRED`; the client sends the user to the new-password page.
- `POST /api/v1/me/password` is the set-new-password endpoint: while `passwordChangeRequired` is set, `currentPassword` is not needed. Added error code `SAME_PASSWORD`.
- Email, employee ID and capacity are editable by site admins only (P-31); `PATCH /me` ignores them.
- Added `GET /api/v1/user-lookup` for any signed-in user (pickers): active people, no email.
- Added `GET /api/v1/me/preferences`, and `GET`, `PUT`, `DELETE /api/v1/me/preferences/{key}` (server-side preferences, per user).

BE-2
- Added spaces: `/api/v1/spaces` (list, create, filter options), `/spaces/{key}` (get, patch, archive, unarchive, delete, trash restore, settings summary), and per space: roles, members, permissions, priorities (with order), work types (with remove impact, fields), versions, components. `GET /api/v1/role-names`.
- Added error codes: `SPACE_KEY_TAKEN`, `SPACE_KEY_LOCKED`, `SPACE_ARCHIVED`, `NAME_TAKEN`, `ROLE_IN_USE`, `ROLE_PROTECTED`, `LAST_SPACE_ADMIN`, `LAST_PRIORITY`, `PRIORITY_IN_USE`, `PRIORITY_IS_DEFAULT`, `LAST_WORK_TYPE`, `WORK_TYPE_IN_USE`, `WORK_TYPE_PROTECTED`, `USER_NOT_ASSIGNABLE`.

BE-3
- Added `/api/v1/statuses` (with usage), `/api/v1/resolutions`. The final flag defaults off (P-21, P-24); a final status must be in the done category (`FINAL_STATUS_CATEGORY`). Seeded: To Do, In Progress, Done (only Done final) and a locked, published default workflow where any status moves to any other (P-22).
- Added `/api/v1/workflows` (list, create, get, copy, patch, delete), shared draft (`PUT/DELETE /{id}/draft`, `POST /{id}/draft/impact`), `POST /{id}/publish`; assign a workflow to a work type with `PUT /spaces/{key}/work-types/{id}/workflow` and its `/impact` (migration mapping); `GET /work-items/{key}/transitions`.
- Added error codes: `STATUS_IN_USE`, `WORKFLOW_INVALID`, `WORKFLOW_IN_USE`, `WORKFLOW_LOCKED`, `WORKFLOW_CHANGED`, `WORKFLOW_NOT_AVAILABLE`, `NO_DRAFT`, `MIGRATION_REQUIRED`, `MIGRATION_COUNTS_CHANGED`, `TRANSITION_NOT_ALLOWED`, `TRANSITION_CONDITION_FAILED`, `TRANSITION_VALIDATION_FAILED`, `ITEM_ARCHIVED`.

Contract: abd71bb33155873b

## 0.2.0 (BE-1)

Additions only; nothing breaks. For FE-1 and FE-2.

- Added `POST /api/v1/auth/sign-in` (public): takes `identifier` (username or email) and `password`, sets the session cookie, returns `UserDto`. Every failure is the same 401, code `INVALID_CREDENTIALS`. 429, code `TOO_MANY_ATTEMPTS`, after repeated failures.
- Added `POST /api/v1/auth/sign-out` (public, safe to repeat): 204.
- Added `GET` and `PATCH /api/v1/me`, and `POST /api/v1/me/password`. A wrong current password is 400, code `WRONG_PASSWORD`, not 401, so the client must not treat it as signed out.
- Added, for site admins: `GET` and `POST /api/v1/users`; `GET`, `PATCH` and `DELETE /api/v1/users/{id}`; `POST /api/v1/users/{id}/password`, `/deactivate` and `/reactivate`.
- Added `UserDto`, `UserListDto`, `SiteRole` and the request DTOs. `initials` comes from the server; show it when `avatarUrl` is null.
- Added error codes: `USERNAME_TAKEN` and `EMAIL_TAKEN` (409, with the field in `fieldErrors`), `LAST_ADMIN` (409), `INVALID_CURSOR` (400).
- Added 429 to the documented error responses.
- A session ends after 8 hours with no request. Any call may then answer 401, and the client should send the user to sign-in.
- All API responses now carry `Cache-Control: no-store`.

Contract: 394609747a352780

## 0.1.0 (BE-0)

First contract. Nothing to break.

- Added conventions, in the document's description: error shape, cursor pagination, timestamps, date-only values, durations.
- Added `ErrorResponseDto` and `PageInfoDto`.
- Added session cookie security scheme. Operations need it unless they declare `security: []`.
- Added `GET /api/v1/health` (public).
- Added `GET /api/v1/settings/public` (public): returns `productName` for the top bar, tab title and sign-in page (BR-01).
- Added `PUT /api/v1/settings/product-name` (site admins). Sign-in arrives in BE-1, so until then this always answers 401 outside tests.

Contract: 85ec7e157a4a54ea
