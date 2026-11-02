# Profile (DS-3)

Status: **Ready**. Requirements: US-02, US-03, N-TZ, P-30, P-31, P-32. Contract: `GET`, `PATCH /api/v1/me`; `POST /api/v1/me/password`.

**Best effort (P-01).**

**Route:** `/profile`, from the profile menu. **Tab title:** `Profile – {productName}`. Every signed-in user; own profile only.

## Layout

Main area, one column, 600 px wide, padding 24 px. `h1` "Profile".

**Header row.** 96 px avatar, then display name in `sectionTitle` and email in `small`.

**Details form** (not inline edit †: these rarely change, and Save gives one clear moment of validation). Editability per P-31:

| Field | Control | Rule |
|-------|---------|------|
| Display name* | Text | 1 to 120 characters |
| Avatar | 96 px preview; Default button "Upload photo" (`ImagePlus`); Subtle "Remove" when set | P-32: **appears with BE-5's file storage**; until then the row shows initials only, with no controls (P-02). JPEG, PNG or WebP †, up to 2 MB †: "Choose a JPEG, PNG or WebP image under 2 MB." Cropped to a square centre †. Remove returns to initials |
| Time zone | Select with search, IANA names | Changes how times display, once saved. Never changes due dates (N-TZ) |
| Email | Read-only text | Helper: "Ask a site admin to change this." |
| Employee ID | Read-only, en dash if none | As above |
| Weekly capacity | Read-only, "{n} hours" | As above |
| Username | Read-only | |

Footer: Primary "Save", disabled until something changes. Toast "Your profile has been saved." Avatar upload saves on its own, with progress on the preview; failure: "Couldn't upload this photo. Try again."

**Password section.** `sectionTitle` "Password", 32 px below. Fields: Current password*, New password*, Confirm new password*, each with show or hide. Helper: "Use 8 to 128 characters." Button: Default "Change password". Sentence: "This signs you out on your other devices."

| Case | Treatment |
|------|-----------|
| `WRONG_PASSWORD` (400) | Under Current password: "That password isn't correct." It doesn't sign the user out |
| Wrong length, no match | As `sign-in.md` |
| Success | Fields cleared; toast "Your password has been changed." |

## States

Loading: skeleton at final layout. Load error: shell's server error page. Save failure: error banner at the form's top, values kept. Leaving with unsaved changes: "Discard your changes?" with Keep editing, Discard. Permission denied and empty don't apply.

**BE note:** `UpdateProfileDto` in the 0.2.0 contract still accepts email, employee ID and capacity from the user; P-31 makes those admin-only.
