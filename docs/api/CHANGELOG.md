# iJIRA API changelog

Owned by BE, read by FE (PLAN.md section 6.1). The newest entry comes first. Every contract change gets an entry, and breaking ones are marked and name the affected FE package.

Each entry ends with the line `Contract: <hash>`, which `npm run openapi` prints. `npm run openapi:check` and `npm test` fail if `openapi.yaml` is out of date or the current contract has no entry.

## 0.5.0 (BE-5)

Additions only; nothing breaks. For FE-6 (comments, attachments, links, activity, notification panel, avatar upload), FE-1 and FE-8 (bell, For you).

- Comments: `GET`, `POST /work-items/{key}/comments`; `PATCH`, `DELETE /comments/{id}`. Body is HTML. `mentionedUserIds` says whom the body mentions (the server does not parse HTML); each gets a Direct notification, and only people newly mentioned on an edit. `canEdit` and `canDelete` are per comment (author; Administrators may delete, A-10). Archived items refuse comments (`ITEM_ARCHIVED`).
- Attachments: `GET`, `POST /work-items/{key}/attachments` (multipart, part `file`, one file per request), `GET /attachments/{id}/content`, `DELETE /attachments/{id}`. Over 10 MB is 413, code `PAYLOAD_TOO_LARGE`; an empty file is 400. `contentUrl` works as an image source; add `?inline=true` for PNG, JPEG, GIF and WebP. Every other type, SVG and HTML included, is always a download.
- Avatar (P-32): `POST /me/avatar` (multipart, part `file`; JPEG, PNG or WebP up to 2 MB; the type is read from the bytes), `DELETE /me/avatar`, `GET /avatars/{id}`. `UserDto.avatarUrl` and `UserSummaryDto.avatarUrl` then point at it, with a changing `?v=`. Over 2 MB is 413. `PATCH /me` with `avatarUrl` still works and replaces an uploaded photo.
- Links: `GET`, `POST /work-items/{key}/links`, `DELETE /work-items/{key}/links/{linkId}`. Seven wordings (`LinkWording`); the other item reads the inverse. Items the caller cannot see are left out of the list. Error `LINK_EXISTS`.
- Watchers: `GET`, `POST /work-items/{key}/watchers` (no body means watch), `DELETE /work-items/{key}/watchers/{userId}`. The creator and anyone who comments or comments through a move become watchers on their own; the assignee does not (P-36).
- Notifications (NT-01): `GET /notifications?tab=direct|watching`, `GET /notifications/unread-counts` (poll no more than every 30 s), `POST /notifications/{id}/read`, `POST /notifications/read-all` (both tabs). Events: Direct `mentioned`, `assigned`; Watching `commented`, `status_changed`, `assignee_changed`, `unassigned`, `updated`. Nobody is told of their own action and no event appears on both tabs. Rows about items the person can no longer see are left out of lists and counts (P-14). Mentions in a description are not notified yet.
- Stars and recents: `GET /me/stars`, `PUT`, `DELETE /me/stars/{kind}/{id}` (space and board; filter answers 400 `STAR_KIND_UNAVAILABLE` until Phase 2), `GET /me/recent-items` (up to 50), `GET /me/recent-spaces` (up to 20). `GET /work-items/{key}` records the item and `GET /spaces/{key}` records the space as viewed.
- History gained the fields `attachment` and `link` (text values; `link` reads like "blocks PTB-2").
- Added error codes: `LINK_EXISTS`, `PAYLOAD_TOO_LARGE`, `STAR_KIND_UNAVAILABLE`.

Contract: 72ff4e631496b6e9

## 0.4.0 (BE-4)

Additions only; nothing breaks. For FE-5 (work item view, create dialog). The `info.version` in openapi.yaml was still 0.2.0 and is now 0.4.0 to match this log.

- Added `POST /api/v1/spaces/{spaceKey}/work-items` (create) and `GET`, `PATCH`, `DELETE /api/v1/work-items/{key}`. `WorkItemDto` carries everything the view shows, `permissions` (edit, assign, transition, delete, create, comment, administer) for hiding controls, `childProgress` ("{done} of {total} done", counted by status category, P-07), `watching` and `watcherCount`.
- Keys (WI-02): `PTB-n`, numbers never reused. `GET /work-items/{old key}` returns the item under its current key with `movedFrom` set, for the redirect and the "{old} moved to {new}" banner. Keys are matched ignoring case.
- Edit sends only changed fields; `null` clears an optional field. `labels`, `componentIds`, `fixVersionIds`, `affectsVersionIds` replace the whole list. `originalEstimate` is duration text (2w 4d 6h 45m; a bare number is hours, P-28), returned as `originalEstimateMinutes`. Status changes use `/work-items/{key}/transitions`; resolution cannot be written (P-07, P-21). Required fields set on the work type's screen are enforced on create and when clearing a value.
- Added `GET /work-items/{key}/children` (rank order, paged, with `progress`), `GET /work-items/{key}/history` (newest first by default; `kind` says how to show each value; creation is the first entry; user values arrive as display names, "Former user" after anonymising, P-38).
- Added item menu actions: `POST /work-items/{key}/clone`, `/move`, `/convert`, `/archive`, `/restore`, `GET /work-items/{key}/delete-impact`. Delete is soft, takes sub-tasks along, and detaches an epic's children. Archive and restore need Delete work items (P-43); an archived item still opens (`archived: true`) and refuses edits with `ITEM_ARCHIVED`.
- Move: a new space gives a new key; sub-tasks move along; components, versions and the parent link do not follow; priority maps by name. Same space with another type of the same level changes the type only.
- Added error codes: `INVALID_HIERARCHY` (WI-01), `REQUIRED_FIELD_MISSING`, `INVALID_DURATION` (now also used by item fields), `STATUS_REQUIRED`, `MOVE_PARENT_INSTEAD`, `HAS_SUBTASKS`, `ITEM_NOT_ARCHIVED`, `NO_SUBTASK_TYPE`, `WORK_TYPE_GONE`.
- The creator becomes a watcher on create and clone (P-36). Watch and unwatch endpoints arrive with BE-5.

Contract: c003f22621417f7c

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
