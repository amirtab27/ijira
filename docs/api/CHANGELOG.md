# iJIRA API changelog

Owned by BE, read by FE (PLAN.md section 6.1). The newest entry comes first. Every contract change gets an entry, and breaking ones are marked and name the affected FE package.

Each entry ends with the line `Contract: <hash>`, which `npm run openapi` prints. `npm run openapi:check` and `npm test` fail if `openapi.yaml` is out of date or the current contract has no entry.

## 0.1.0 (BE-0)

First contract. Nothing to break.

- Added conventions, in the document's description: error shape, cursor pagination, timestamps, date-only values, durations.
- Added `ErrorResponseDto` and `PageInfoDto`.
- Added session cookie security scheme. Operations need it unless they declare `security: []`.
- Added `GET /api/v1/health` (public).
- Added `GET /api/v1/settings/public` (public): returns `productName` for the top bar, tab title and sign-in page (BR-01).
- Added `PUT /api/v1/settings/product-name` (site admins). Sign-in arrives in BE-1, so until then this always answers 401 outside tests.

Contract: 85ec7e157a4a54ea
