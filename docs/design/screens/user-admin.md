# User admin (DS-3)

Status: **Ready**. Requirements: US-01, US-02, US-04, US-05, A-01, A-02, P-11, P-27, P-29, P-30, P-31, P-33.

**PO-pending, P-38:** what else deleting anonymises. The delete dialog below is written so its wording doesn't depend on the answer. Contract: `/api/v1/users*` (0.2.0).

**Best effort (P-01).** Layout and † wording are designer assumptions.

**Route:** `/settings/users`. **Tab title:** `Users – {productName}`. **Site admins only.** Others get the shell's permission-denied page (API 403).

## Layout

Main area, width up to `layout.contentMaxWidth`, padding 24 px.

| Element | Spec |
|---------|------|
| Header | `h1` "Users"; right: Primary button "Add user" |
| Toolbar | 16 px below. Search field 240 px, "Search users" (name, username or email, API `search`), 300 ms after typing. Select 180 px: "All users", "Active", "Deactivated" (API `status`). Both in the query string |
| Table | 16 px below; 40 px rows; order by display name (API); cursor, "Load more" |

| Column | Width | Content |
|--------|-------|---------|
| Name | Rest, min 240 px | 24 px avatar; display name; "(You)" for yourself |
| Username | 160 px | Text |
| Email | 240 px | Text, ellipsis, tooltip |
| Employee ID | 112 px | Text or en dash |
| Site role | 112 px | "Site admin" or "User" |
| Status | 112 px | Tag: "Active", "Deactivated", or "Must change password" † for a flagged user |
| Last sign-in | 144 px | Relative, full time in tooltip (US-04). None: "Never" |
| (actions) | 48 px | "…" |

Under 1024 px, hide Employee ID and Username; they stay in the Edit dialog.

**"…" menu:** Edit; Reset password; Deactivate (or Reactivate); divider; Delete (danger).

## Dialogs

**Add user** (600 px). Fields: Display name*, Username*, Email*, Temporary password* with show or hide, Employee ID, Time zone (select, default the admin's), Weekly capacity in hours (default 40), Site role (radio, default User). Footer-left: none. Buttons: Cancel, Add user. Avatar isn't set here: new users show initials. Sentence under the password: "Share this with them yourself. They'll choose their own when they first sign in." (P-30; no email, P-05.) Password rule: 8 to 128 characters.

**Edit user** (600 px). Same fields, without password; username editable. Buttons: Cancel, Save.

**Reset password** (400 px). Title "Reset password for {name}?". Sentence: "They'll be signed out everywhere, and must choose a new password the next time they sign in." Field: Temporary password*. Share sentence as above. Buttons: Cancel, Reset password.

**Deactivate** (400 px). Title "Deactivate {name}?". "They won't be able to sign in or be assigned work. Their history stays." Buttons: Cancel, Deactivate (danger). **Reactivate** has no confirmation; toast "{name} can sign in again."

**Delete** (400 px). Title "Delete {name}?". "Their account is anonymised and shown as Former user wherever it appears. This can't be undone." (P-29.) Buttons: Cancel, Delete (danger). Suggest deactivating instead, with a link button in the dialog: "Deactivate instead".

## Errors and states

| Case | Treatment |
|------|-----------|
| `USERNAME_TAKEN`, `EMAIL_TAKEN` (409) | Under the field: "This username is already in use." / "This email is already in use." |
| Field errors | Per Text field; username pattern `^[A-Za-z0-9._-]{2,64}$`: "Use 2 to 64 letters, numbers, dots, hyphens or underscores." Capacity 0 to 168: "Enter a number from 0 to 168." |
| `LAST_ADMIN` (409, P-33) | Hide Deactivate and Delete and disable the Site admin to User change when the row is the only active site admin, if the list shows it; the server's refusal still applies, in the dialog or as a toast from the menu: "This is the only active site admin. Make someone else a site admin first." Applies to demote, deactivate, delete |
| Own row | Deactivate and Delete hidden on your own row †; Reset password hidden, as Profile covers it |
| Loading | 8 skeleton rows |
| Empty, no results | No-results state "No users match" with Clear filters. The list can't be truly empty: the viewer is in it |
| Error | Error banner "Couldn't load users." with Try again |
| Failed action | Message at the dialog's top; dialog stays |

SSO controls are absent (P-11). Row actions take effect at once; refresh the row.

**Edit user** is also where email, employee ID and weekly capacity change, as they're admin-only (P-31).

**BE:** reset and create must set the must-change flag (P-30), and `UserDto` must expose it for the Status column (see `sign-in.md`).
