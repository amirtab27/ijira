# Space directory: More spaces (DS-2)

Status: **Ready**. Requirements: U-DIR, NV-02, P-14, P-03, A-03. Mockup: `docs/design/mockups/ds2.html#directory`.

**Best effort (P-01).** The spec gives search and two filters only. Columns and † wording are designer assumptions from general knowledge of Jira Cloud.

**Route:** `/spaces`. Filter state lives in the query: `?q=&category=&lead=&sort=&dir=`, so that a filtered view can be bookmarked (NV-04). **Tab title:** `Spaces – {productName}`.

## Layout

Inside main, content width up to `layout.contentMaxWidth`, left aligned, padding 24 px.

| Element | Spec |
|---------|------|
| Header row | `h1` "Spaces" in `pageTitle`. At the right, for **site admins only** (A-03): Primary button "Create space", opening DS-3's dialog. Absent for others |
| Toolbar | 16 px below. Search field 240 px, "Search spaces". Gap 8 px. Select "All categories", 180 px. User picker select "All leads", 180 px. At the right of these, Subtle button "Clear filters", only when a filter is active |
| Table | 16 px below |
| Load more | Default button under the table, centred, 16 px gap. Only when more pages exist |

### Table

40 px rows. Paged by cursor, 25 † rows.

| Column | Width | Content | Sortable |
|--------|-------|---------|----------|
| (star) | 40 px | 24 px Icon button, `Star`. Filled when starred, `aria-pressed`, labelled "Star {name}" or "Remove star from {name}" | No |
| Name | Rest, min 240 px | Space icon 20 px, then name as link to `/spaces/KEY` | Yes, default A to Z |
| Key | 96 px | Key | Yes |
| Lead | 200 px | 24 px avatar and display name. Deactivated: greyed avatar, per Avatar | Yes |
| Category | 160 px | Category name; none: en dash | No |
| (actions) | 48 px | "…" More actions, only with something to offer | No |

**There is no Type column.** Board type belongs to the board, and one space can hold both (P-03).

Under 1024 px: Lead shows avatar only, in 64 px, with the name in its tooltip and `aria-label`. Key, Name and Category stay.

**"…" menu:** "Space settings" for site admins and that space's Administrators (`/spaces/KEY/settings/details`). DS-3 adds its archive, restore and delete actions, and its route to archived and trashed spaces. They aren't listed here: this directory shows active spaces only.

## Behaviour

- **Scope (U-DIR, P-14):** lists only the user's spaces; site admins get all, including spaces they aren't members of. This is enforced by the API.
- **Filter options must follow the same scope.** The Category and Lead lists come from the spaces the user can see, so that they don't reveal hidden spaces.
- **Search** matches name or key, part-word, ignoring case. It applies 300 ms after typing stops, with no Enter needed. Esc clears the field.
- **Filters combine with AND.** Each is single-choice †.
- **Changing search, filter or sort** resets to the first page, replaces the URL rather than adding history, and returns keyboard focus nowhere new: it stays in the control.
- **Starring** updates the sidebar at once. A failure reverts it, with a failed-action toast.
- **Row click:** the Name link only. Other cells hold their own controls, or are plain text.
- **Screen readers:** after a search or filter change, a polite live region says "{n} spaces" or "No spaces match".

## States

| State | Trigger | Treatment |
|-------|---------|-----------|
| Loading | First load | Header and toolbar live; 8 skeleton rows |
| Reloading | Filter change | Existing rows stay at 60% † opacity, `aria-busy`, until results arrive; no layout jump |
| Empty, member | User has no spaces at all | Page Empty state, `FolderKanban`. "No spaces yet". "You aren't a member of any spaces. Ask a site admin to add you." Toolbar hidden |
| Empty, admin | Site has no spaces | `FolderKanban`. "No spaces yet". "Create a space to get started." With "Create space". Toolbar hidden |
| No results | Filters match nothing | No-results Empty state, `SearchX`. "No spaces match". "Try a different search or clear the filters." With "Clear filters" |
| Error | Load fails | Error Message banner in place of the table: "Couldn't load spaces." with Try again. Toolbar stays |
| Load more failed | | Rows stay; button returns; failed-action toast |
| Permission denied | | Not applicable: every signed-in user may open it, and sees only their own spaces |
| Bad query value | An unknown category or lead id in the URL | Ignored, treated as "All" |

## Data

BE-2 provides the list (search, category, lead, sort, cursor), each space's star and "can administer" values, and the filter options. Not yet in `openapi.yaml`.
