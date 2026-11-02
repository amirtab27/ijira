# Sign-in (DS-2)

Status: **Ready**. Requirements: US-01, BR-01, BR-02, BR-03, NV-04, N-A11Y, N-SEC; A-01, A-02, P-11. Mockup: `docs/design/mockups/ds2.html#signin`.

**Best effort (P-01).** Layout and † wording are designer assumptions, not checked against a live screen.

**PO-pending, non-blocking:** forced password change after an admin reset (reported to the PM). This spec has no such step. If the PO wants one, a state is added here and in DS-3; nothing below changes.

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

## Accessibility

Labels stay visible above the fields; placeholders aren't used. Errors link through `aria-describedby`. Tab order: username, password, show password, Sign in. The eye button has `aria-pressed`. Text on sunken and card surfaces meets the ratios in `foundations.md`.

## Data

Sign-in, sign-out and current-user calls come from BE-1, not yet in `openapi.yaml`. FE-1 needs the contract's error shape to tell 401, 429 and others apart. BE is asked to return the same 401 in all three failure cases.
