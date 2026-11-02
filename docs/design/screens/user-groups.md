# User groups admin (DS-10)

Status: **Ready**. Phase 2. Requirements: U-GRP, P-13, US-05, SE-03 (`membersOf()`), SE-04 (group sharing). Mockup: `docs/design/mockups/ds10.html#groups`. BE-9 contract isn't published yet.

**Best effort (P-01).** Layout and † wording are designer assumptions. Groups are minimal (P-13): a name, a description and members. They carry no permissions in this build; they are used by the query function `membersOf("group")` and by sharing a saved filter.

**Route:** `/settings/groups`, and `/settings/groups/{id}` for one group. **Menu:** "User groups" in the settings menu (`shell.md`). **Tab title:** `User groups – {productName}`. **Site admins only;** others get the shell's permission-denied page (API 403).

## 1. List

| Part | Spec |
|------|------|
| Header | `pageTitle` "User groups"; right: Primary "Create group" |
| Toolbar | Search "Search groups" |
| Table | 40 px rows, by name. Columns: Name (link to the group); Description (one line, tooltip); Members ("{n}"); (actions) "…" with "Edit", "Delete" |
| Empty | `Users` icon, "No user groups yet", "Groups let you share filters with a set of people." and Primary "Create group" |
| No results | "No groups match", Clear |
| States | Skeleton rows; banner with Try again; Load more |

## 2. Create and edit group

Modal, 400 px. Title "Create group" or "Edit group". Footer: Cancel; Primary "Create" or "Save".

| Field | Spec |
|-------|------|
| Name* | Text, 1 to 60 characters; unique, ignoring case: "A group with this name already exists." |
| Description | Optional, multi-line, up to 200 characters |

Create takes the admin to the new group's page so members can be added. Renaming a group keeps its members and its filters shared with it; saved queries that name it in `membersOf("…")` stop working until updated. The rename dialog says so: "Queries that use the old name need updating." (shown only when renaming).

## 3. Group page

Breadcrumb "Settings / User groups / {name}". `pageTitle` the name; description in `body`, `text.subtle`; right: Default button "Edit" and "…" "Delete".

| Part | Spec |
|------|------|
| Add members | A multi-select "Add people" (async user search by name, username or email; active users only, ones already members excluded) with Primary "Add". Adding is immediate; toast "{n} people added." |
| Members table | 40 px rows, by name. Columns: Name (24 px avatar and display name); Email; Status (Tag "Deactivated" if so, else blank); (actions) `X` Icon button "Remove {name}" |
| Remove | At once, toast "{name} was removed." with Undo †; a deactivated user can be removed too. Removal ends that user's access through group-shared filters, nothing else |
| Search | Field "Search members" above the table |
| Empty | "No members yet", "Add people to this group." |

Deactivated users stay members and show as such, so reactivating restores them. A deleted (anonymised) user is removed from every group (P-29).

## 4. Delete group

Confirmation, 400 px. Title "Delete {name}?". Body: "{n} filters shared with this group become private to their owners. Queries that use it will show an error." (zero uses: "Its members are not affected.") Cancel; Danger "Delete group". Success: back to the list, toast "{name} was deleted."

## 5. Where groups appear elsewhere

The filter sharing Select (`search.md` section 4.2) lists groups for any signed-in user, by name only: members are never shown outside this admin. The query editor suggests group names inside `membersOf("")`.

## 6. Components used

Table, Text field, Multi-select with async search, Modal, Tag, Toast, Skeleton, all from `components.md`. No new tokens.
