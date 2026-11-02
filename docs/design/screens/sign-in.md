# Sign-in (DS-2)

Status: **Ready**. Requirements: US-01, US-02, BR-01, BR-02, BR-03, NV-04, N-A11Y, N-SEC; A-01, A-02, P-11; PO's choice of a forced password change after an admin reset. Mockup: `docs/design/mockups/ds2.html#signin`.

**Best effort (P-01).** Layout and † wording are designer assumptions, not checked against a live screen.

**PO decision P-30:** a password change is forced at next sign-in after an admin reset, and for new admin-created accounts. Passwords are 8 to 128 characters, length rule only. See "Set a new password". Not yet in `openapi.yaml`.

**Route:** `/signin`. **Tab title:** `Sign in – {productName}`. No shell.

## Layout

Page background `surface.sunken`. Card centred both ways, staying 24 px clear of the viewport edges, and scrolling with the page on short screens.

| Element | Spec |
|---------|------|
| Card | `size.dialog.small` wide (400 px), `surface.default`, `radius.container`, `shadow.card`, padding 32 px |
| Logo | Centred, 48 px high by 112 px wide, `client/public/integra-logo.png`, `alt="Integra"` |
| Title | `h1`, 16 px below logo, centred, `dialogTitle`: "Sign in to {productName}" |
| Message banner | When present, 16 px below title. Full width. Shifts the fields down |
| Username or email | Text field, 24 px below title or banner. `autocomplete="username"`, `autocapitalize="none"`, `spellcheck="false"`. Focused on load |
| Password | Text field, 16 px below. `autocomplete="current-password"`. Trailing 24 px Icon button, `Eye` or `EyeOff`, "Show password" or "Hide password" |
| Sign in | Primary button, full width, 32 px, 24 px below. Enter in either field submits |
| Help line | 16 px below, centred, `small`, `text.subtle`: "Forgot your password? Ask a site admin to reset it." Plain text, no link (A-02) |

**Absent on purpose:** sign-up (A-01), "forgot password" link (A-02), SSO button (P-11), remember me, top bar, any Atlassian art (BR-03).

**Product name** comes from `GET /api/v1/settings/public`, which needs no session. While it loads, or if it fails, use the resource-file default so the page never shows a blank title.

## States

| State | Trigger | Treatment |
|-------|---------|-----------|
| Default | | As above. No banner when a signed-out user simply landed here from a deep link |
| Field empty | Submit with a blank field | Invalid state, message under each field: "Enter your username or email", "Enter your password". Focus the first invalid field. No request sent. Validate on submit only |
| Submitting | | Button Loading state, fields read-only, second submit blocked |
| Wrong details | 401 | Error banner, `role="alert"`: "Incorrect username, email or password." Password cleared and focused; username kept. **Same message and timing for a wrong password, an unknown user and a deactivated user** (US-01, US-02), so it never shows which applied |
| Too many attempts † | 429, if BE-1 rate limits | Error banner: "Too many attempts. Wait a few minutes and try again." |
| Can't reach server | Network failure or 5xx | Error banner: "Couldn't sign in. Check your connection and try again." Both fields kept |
| Session ended | Arrived with `reason=expired` | Information banner: "Your session has ended. Sign in again to continue." Removed on the next submit |
| Already signed in | Valid session on `/signin` | Redirect at once to `next`, or `/for-you` |

Loading has no skeleton: the page is static. There is no permission-denied state, as the page is public; the empty state doesn't apply.

## Behaviour

- **Username or email** are one field. Trim surrounding spaces from it, never from the password.
- **Show password** returns to hidden on submit.
- **Success:** go to `next` if valid, else `/for-you`. Use replace, so Back doesn't return to sign-in. A valid destination that the user may not see then shows the shell's not-found page.
- **`next` validation, to prevent an open redirect (N-SEC):** it must start with a single `/`, not `//` or `/\`, must not contain a scheme, and must not be `/signin`. Anything else is ignored and `/for-you` is used.
- **`next` is kept** across failed attempts. `reason` isn't.
- Signing out goes to plain `/signin`.

## Set a new password

**Route:** `/signin/new-password`, with `next` carried over. **Tab title:** `Set a new password – {productName}`. No shell. Same page background and card as sign-in.

**Trigger.** Sign-in succeeds and the user's "must change password" flag is on. Instead of going to `next`, replace the URL with this route. The flag is checked on the server, not only here: until it clears, **every route in the app redirects here**, and the API refuses other calls.

| Element | Spec |
|---------|------|
| Logo | As sign-in |
| Title | `h1`, `dialogTitle`: "Set a new password" |
| Sentence | `body`, centred, 8 px below. After a reset: "A site admin reset your password. Choose a new one to continue." For a new account: "Welcome. Choose your own password to continue." BE says which applies; if it doesn't, use "Choose a new password to continue." |
| New password | Text field, 24 px below. `autocomplete="new-password"`. Show or hide button as sign-in. Focused on load. Helper text: "Use 8 to 128 characters." |
| Confirm new password | Text field, 16 px below. `autocomplete="new-password"`. Same show or hide button |
| Save password | Primary button, full width, 24 px below |
| Sign out | Subtle button, full width, 8 px below. Ends the session; goes to plain `/signin` |

The temporary password isn't asked for again: the user has just typed it.

| State | Trigger | Treatment |
|-------|---------|-----------|
| Field empty | Submit with a blank | "Enter a new password"; "Confirm your new password" |
| Wrong length | Under 8 or over 128 | Under the field: "Use 8 to 128 characters." |
| No match | Fields differ | Under Confirm: "These passwords don't match." |
| Same as temporary | Server refuses | Under New password: "Choose a password different from the one your admin set." |
| Submitting | | Button Loading, fields read-only |
| Server failure | Network or 5xx | Error banner: "Couldn't save your password. Try again." Fields kept |
| Session ended | 401 here | `/signin?reason=expired`, keeping `next`. The temporary password still works, and this step comes back |
| Reset again by admin | Session ends with the reset | As session ended, then sign in with the newest password |
| Success | | Go to `next` if valid, else `/for-you`, using replace. Toast: "Your password has been changed." |
| Direct visit, flag off or signed out | | Flag off: redirect to `next` or `/for-you`. Signed out: `/signin` |

The user can't skip this step: no Cancel, no link into the app, and Back returns here.

## Accessibility

Labels stay visible above the fields; placeholders aren't used. Errors link through `aria-describedby`. Tab order: username, password, show password, Sign in. The eye button has `aria-pressed`. Text on sunken and card surfaces meets the ratios in `foundations.md`.

## Data

`POST /api/v1/auth/sign-in`, `POST /api/v1/auth/sign-out` and `GET /api/v1/me` are in the contract; failures are the same 401 `INVALID_CREDENTIALS` and 429 `TOO_MANY_ATTEMPTS`, matching the states above.

**Needed from BE, not in the contract yet:** a "must change password" flag on the user, set by `POST /api/v1/users/{id}/password` and by `POST /api/v1/users`, and saying which of the two applied; a server guard refusing other calls while it's on; a way to set the new password without the current one in that state (today's `POST /api/v1/me/password` takes the current one, and it should stay required otherwise); refusal of the same password, with an error code. Length is fixed at 8 to 128 (P-30), so the client may hard-code it in validation and copy.
