# iJIRA API changelog

Owned by BE, read by FE (PLAN.md section 6.1). The newest entry comes first. Every contract change gets an entry, and breaking ones are marked and name the affected FE package.

Each entry ends with the line `Contract: <hash>`, which `npm run openapi` prints. `npm run openapi:check` and `npm test` fail if `openapi.yaml` is out of date or the current contract has no entry.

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
