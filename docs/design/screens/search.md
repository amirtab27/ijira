# Search page, query editor, filters, bulk edit and List tab (DS-10)

Status: **Ready**. Phase 2. Requirements: SE-02, SE-03, SE-04, WI-11, WI-06, P-02, P-04 (CSV only; Excel is Phase 3), P-14, P-17, P-18, P-50. Mockup: `docs/design/mockups/ds10.html#search`. BE-9 and BE-14 contracts aren't published yet.

**Best effort (P-01).** Layout, option lists and † wording are designer assumptions from general knowledge of Jira Cloud. **The query grammar belongs to BE-9** (SE-03): this page specifies the editor and shows the grammar as a guide for examples; where the contract differs, the contract wins and this page follows it.

## 1. The search page (SE-02)

**Route:** `/search`, with `?mode=basic|query`, `?query={text}` and `?filter={id}` (a saved filter). **Opens from** the global search (`global-search.md`: pressing Enter with nothing highlighted), the sidebar Filters flyout, and links elsewhere. **Tab title:** `{filterName or "Search"} – {productName}`. Signed-in users only. **Results show only what the user may see** (P-14); a saved query never widens that.

### 1.1 Layout

| Part | Spec |
|------|------|
| Title row | `pageTitle`: the filter's name, or "Search". Beside a saved filter, a star toggle (section 5) and the owner in `small`. Right: Default button "Save as" (and "Save" when the user owns a changed filter), and "…" |
| Mode switch | Segmented control "Basic" and "Query" (SE-02), 32 px |
| Criteria | Section 1.2 (basic) or 2 (query), 16 px below |
| Toolbar | Below the criteria: the count "{n} work items" on the left (`aria-live`), then right: "Columns" (section 1.4), "Export", and a layout toggle "List view" and "Detail view" |
| Results | Section 1.3 |

### 1.2 Basic mode

A row of controls, 32 px, wrapping:

| Control | Spec |
|---------|------|
| Space | Multi-select of the user's spaces (all for site admins), "Space" |
| Work type | Multi-select, "Type" |
| Status | Multi-select grouped by category, "Status" |
| Assignee | User multi-select with "Unassigned" and "Current user" |
| Text | Search field "Contains text", searches summary, description and comments |
| More | Default button "More" with `Plus`: a menu of further criteria, each adding a control: Reporter, Priority, Label, Fix version, Component, Resolution, Created, Updated, Due date, Sprint, and each custom field by name. Added ones show an `X` to remove |
| Search | Primary button "Search", also triggered by Enter in the text field. Controls apply on Search, not live |

Dates use a Select "Any time", "Last 7 days", "Last 30 days", "Custom range" (two Date pickers). Basic mode builds a query; the "Query" switch shows it (section 2.4).

### 1.3 Results

Table, `role="grid"`, 40 px rows, sticky header, 50 rows per page with a footer: "{from}–{to} of {n}", Previous and Next, and a Select "50 per page" ("25", "50", "100").

| Part | Spec |
|------|------|
| Selection | Leading checkbox column; the header checkbox selects the page. Section 6 |
| Cells | Per column below. Key is struck through in a final status (P-18); due date is red with `TriangleAlert` when due today or earlier and not final (P-17); status is the interactive lozenge; estimates and time use TT-02 format |
| Sort | Click a header to sort; again to reverse; a third time to clear. The sorted header shows `ArrowUp` or `ArrowDown` and `aria-sort`. Sorting rewrites the query's ORDER BY; in a saved filter it makes it changed (Save appears) |
| Inline edit | Click a cell, or Enter on it, to edit in place for the fields that allow it: summary, assignee, priority, status, labels, due date, original estimate, fix versions, components, and custom fields by type. Esc cancels, Enter saves. The row is re-checked afterward: an item that no longer matches stays until the next search, greyed with the tooltip "No longer matches the query." |
| Open | Click the key or summary opens the work item, in **Detail view** below, or `/browse/KEY` from List view with Cmd/Ctrl or middle click |
| Empty | `SearchX`, "No work items found", "Try changing the search or clearing a filter." |
| No query run | Basic mode before the first search shows the results of the default query "assigned to me, not final, by Updated": the user's work |
| Errors | Invalid query: message under the editor (section 2.3), results unchanged. Server error: banner with Try again |
| Loading | Skeleton rows; the previous results dim at 60% when a new search runs |

**Detail view.** Two panes under the toolbar: left a list of rows 360 px wide (tile, key, summary, status lozenge, assignee avatar), right the work item in the panel layout (`work-item-view.md`), opened for the first result and then for the selected row. Up and Down move rows (`J` and `K`). The URL gains `?item=KEY`. The choice of view persists per user. Tablet: Detail view is the only layout under 1,024 px, with the item opening as a full screen.

### 1.4 Columns (SE-02)

"Columns" opens a Popover, 320 px: a Search field "Search columns"; a checkbox list of all columns (standard fields and custom fields); a list "Selected columns" with `GripVertical` handles and Move up and Move down buttons for order; buttons "Reset to default" and "Done". Key and Summary can be hidden but at least one column must stay: "Keep at least one column." Default columns: Type, Key, Summary, Assignee, Reporter, Priority, Status, Resolution, Created, Updated, Due. The choice persists per user, and is separate for a saved filter's page †.

### 1.5 Export (P-04)

"Export" is a menu button: "CSV (current fields)" and "CSV (all fields)". Excel is Phase 3 and absent. The file is the whole result set, not the page, up to 10,000 rows (PO); beyond that a Message banner appears first: "Only the first 10,000 work items will be exported." Cancel; Primary "Export". The export prepares in the background for large sets: the button shows loading and the browser downloads when ready; failure toast "Couldn't export. Try again." The file name is `{filter name or "search"}-{date}.csv`.

## 2. Query editor (SE-03)

### 2.1 Editor

A code-style multi-line field, `font.familyCode`, minimum 2 lines, growing to 8, `border.input`, radius 3 px, with line numbers hidden. Placeholder: `type = Bug AND status != Done ORDER BY created DESC`. Beside it, the Primary "Search" button at the right (32 px). Enter runs the search; Shift+Enter adds a line. `aria-label` "Query". Below, a `small` help line: "Press Ctrl+Space for suggestions." and a link button "Syntax help" opening the guide in section 2.5.

### 2.2 Autocomplete

A listbox popover under the caret, up to 10 rows, appearing as the user types and on Ctrl+Space (Cmd+Space is taken by the system on macOS †: Ctrl+Space on both).

| After | Suggests |
|-------|----------|
| Nothing, or AND, OR, NOT, `(` | Field names: the standard fields and each custom field by name; the names are quoted when they contain spaces |
| A field | The operators allowed for that field's type |
| An operator | Values for the field: statuses, work types, priorities, users (with "currentUser()"), labels, versions, components, sprints, spaces, resolutions, the select options of a custom field; and functions that return that type |
| A complete condition | AND, OR, ORDER BY |
| ORDER BY | Field names, then ASC and DESC |

Each row shows the suggestion, a `small` kind label ("field", "operator", "value", "function", "keyword") and, for users and spaces, the avatar or key. Typing filters the list; value lists load from the server with a 200 ms debounce and a spinner row; "No suggestions" otherwise. Up and Down move, Enter or Tab accepts and keeps typing, Esc closes. A selected value with spaces is inserted in double quotes. Role `combobox` with `aria-activedescendant` and a live region "{n} suggestions".

### 2.3 Errors

The query is checked 400 ms after the last keystroke and on Search. Syntax errors are shown with the position, as the server returns them: a wavy `danger.default` underline at the position and a message under the editor with `CircleAlert`: "Line 1, column 18: expected a value." Search is disabled while the error stands. The message is linked to the field by `aria-describedby` and `aria-invalid` is set. Unknown field or value: "Field 'colour' doesn't exist." and "Value 'Blocked' doesn't exist for status." †. A saved query that errors when run (a deleted field or option) shows the same banner above the results, with the filter loaded for repair.

### 2.4 Switching modes

Basic to Query always works and fills the editor with the generated query. Query to Basic works only when the query uses just the Basic controls joined by AND with at most an ORDER BY; otherwise the switch is refused with a Message banner: "This query can't be shown in Basic mode. Keep editing it as a query." and the mode stays.

### 2.5 Syntax help

A modal, 600 px, "Query syntax", content †:

| Part | Content |
|------|---------|
| Shape | `field operator value`, joined by AND, OR, NOT, with parentheses, and an optional `ORDER BY field ASC or DESC` |
| Operators | `=` `!=` `~` (contains) `!~` `>` `>=` `<` `<=` `IN` `NOT IN` `IS EMPTY` `IS NOT EMPTY`, and for history `WAS` and `CHANGED` (when built; PLAN 5.5) |
| Functions | `currentUser()`, `membersOf("group")`, `now()`, `startOfDay()`, `startOfWeek()`, `endOfWeek()`, `openSprints()` |
| Examples | `assignee = currentUser() AND status != Done`; `labels = cost-savings ORDER BY priority DESC`; `assignee IN membersOf("QA team")` |

The modal lists only what the server says it supports, from the contract; this table is the fallback.

## 3. Fields available

Every standard field and custom field by name. The editor and the Columns popover take the list from the server, so a new custom field appears without a release. Queries are limited to the user's visible spaces however written (P-14).

## 4. Saved filters (SE-04)

### 4.1 Save, edit, delete

| Action | Spec |
|--------|------|
| Save as | A modal, 400 px, "Save filter": Name* (1 to 100 characters, unique among the owner's filters: "You already have a filter with this name."), Sharing (section 4.2). Footer: Cancel; Primary "Save". Success: the page becomes the filter's (`?filter={id}`); toast "{name} was saved." |
| Changed | When the criteria, query or sort differ from the saved query, the title row shows "Edited" in `small` and the buttons "Save", "Save as" and "Reset". "Save" overwrites; "Reset" restores. Leaving with edits asks "Discard changes?" |
| Rename, change sharing | "…" on the page or in the list: "Rename", "Change sharing" (a modal like Save as). Owner or a site admin |
| Duplicate | "…" "Duplicate" opens Save as with the name "Copy of {name}" |
| Delete | Confirmation, 400 px, "Delete {name}?" "It will no longer appear for anyone it was shared with." Cancel; Danger "Delete filter". **Blocked** when boards use it (PO): "Can't delete {name}", "{board names} use this filter." Close |
| Editing a filter that boards use | A banner in the Save confirmation: "{n} boards use this filter. Their work items will change." |

### 4.2 Sharing

A Radio group (schema levels): **Private** (default) "Only you"; **Space** "Members of {space}", with a Select of the user's spaces; **Group** "Members of {group}", with a Select of groups (membership matters in `membersOf()` too); **Everyone** "All signed-in users". A viewer sees results by their own permissions (P-14), never the owner's. A user who can see a filter but not its space gets it, with its results simply smaller. Only the owner (and site admins) edit it; others "Save as" a copy.

### 4.3 Star (SE-04)

A `Star` toggle (`aria-pressed`, "Star filter" / "Remove star") on the page and in the list. Starred filters appear in the sidebar's Filters flyout and the Starred flyout (`shell.md` 4.3). Only filters the user can see can be starred; a filter that loses visibility leaves the list silently.

### 4.4 Filters page

**Route:** `/filters`. **Opens from** the flyout's "View all filters". **Tab title:** `Filters – {productName}`.

| Part | Spec |
|------|------|
| Title | `pageTitle` "Filters"; right: Primary "New filter" (opens `/search`) |
| Tabs | "Starred", "My filters", "Shared with me" (default "My filters"; site admins also get "All filters") |
| Toolbar | Search "Search filters"; Select "Any owner" for Shared with me |
| Table | 40 px rows. Columns: Star toggle (40 px); Name (link to the results); Query (monospace, one line, tooltip full); Owner (avatar, name); Shared with ("Private", the space name, the group name, "Everyone"); Boards ("{n}" using it); "…" |
| "…" menu | "Open", "Rename", "Change sharing", "Duplicate", "Delete" (owner or site admin; others see Open and Duplicate only) |
| Empty | per tab: "No starred filters" / "No filters yet" with "Create a filter from a search." / "Nothing has been shared with you." |
| States | Skeleton rows; "Couldn't load filters." with Try again; Load more |

### 4.5 Boards use a filter

A saved-filter picker replaces the filter text area in Create board and Board settings General (`board-admin.md` 1, `active-sprints.md` 7.1) as a second choice beside "Only work items matching a filter": a Select "Use a saved filter" of the filters the user can see. The board then uses the filter's query live; a note reads "This board follows {name}. Editing the filter changes the board." and a link opens it. The board sets its own ORDER BY ignoring the filter's.

## 5. Sidebar and global search links

The Filters flyout's list is the user's starred filters (`shell.md`), its footer links to `/filters`. Pressing Enter in global search with nothing highlighted opens `/search` in Basic mode with the typed text prefilled as "Contains text" (`global-search.md`).

## 6. Bulk edit (WI-11)

### 6.1 Selecting

The results table (and the List tab, section 7) has the selection column. The header checkbox selects the page; a banner then offers "Select all {n} work items" (the whole result, up to 1,000). Over 1,000: "Bulk change handles up to 1,000 work items. Narrow the search." and the action is disabled. When anything is selected a **selection bar** appears under the toolbar: "{n} selected", Default button "Bulk change", Subtle "Clear". `Esc` clears.

### 6.2 The wizard

Opens a modal, 800 px, "Bulk change {n} work items", with a stepper "1 Choose operation", "2 Details", "3 Confirm". Footer: Cancel; Back; Primary "Next", then "Confirm" on step 3.

**Step 1: operation**, Radio group with one row per operation (WI-11):

| Operation | Needs |
|-----------|-------|
| Change status | Transition work items |
| Change assignee | Assign work items |
| Change sprint | Manage sprints (P-50) |
| Change labels | Edit work items |
| Change priority | Edit work items |
| Delete | Delete work items |

No other operation is offered: Move and Archive are single-item actions in the item menu.

**Step 2: details**

- **Change status:** a Select of statuses reachable (the intersection of the workflows' allowed transitions; items for which the transition isn't allowed appear on the confirm step as skipped). A required-comment or validator rule on a transition is shown on the confirm step as skipped with its reason.
- **Change assignee:** the user picker with "Unassigned". The person must be a member of every selected item's space (the PO's rule); items whose space they aren't in are skipped on the confirm step with "{name} isn't a member of {space}."
- **Change sprint:** a Select of active and future sprints, and "Backlog" to remove from a sprint. Sprints belong to boards, so only items in the chosen sprint's space can go there; others are skipped with "Not in this sprint's space."
- **Change labels:** a Select "Add to existing", "Replace existing", "Remove from existing", then a labels field.
- **Change priority:** a Select of priorities.
- **Delete:** nothing to choose; step 2 shows "Deleted work items can't be restored."

**Step 3: confirm.** A summary: "{n} work items will be changed." with a table of the changes. **Permissions are checked for every item.** Items the user can't change are listed in a collapsed group "Skipped": count, then rows of key, summary and the reason ("No permission to edit", "Transition not allowed", "A required field is missing"). The text first reads: "Of {n} selected, {k} will be changed and {s} will be skipped." Primary "Confirm" is enabled when {k} is above zero. For Delete the danger variant is used and the text says "This can't be undone." A required-field problem is reported there too.

**Running.** The dialog shows a progress bar and "Updating {done} of {k}", closing is allowed ("Close" runs it in the background). At 1,000 items it must complete without freezing the page. **Result:** "{k} work items were changed." with "{s} were skipped" and a collapsible list of failures with reasons, and Primary "Done". A closed dialog shows a toast at the end: "Bulk change finished: {k} changed, {s} skipped." with a link "View". Changes are logged in each item's History as by the user. Others see them via live updates (N-LIVE).

## 7. List tab

**Route:** `/spaces/KEY/boards/ID/list`. **Tab:** "List", for both board types (`tab-bar.md`). It holds **space** data, not board-filtered data. **Tab title:** `List · {spaceName} – {productName}`.

| Part | Spec |
|------|------|
| Frame | Header and tab bar per `tab-bar.md`. Below, a toolbar, then the results table as section 1.3 |
| Scope | Fixed to `space = {KEY}`; the Space criterion is absent |
| Toolbar | Search "Search list"; Type, Status, Assignee, Label multi-selects ("Filter" popover on narrow widths); "Clear filters"; right: "Columns" (section 1.4, separate saved choice), "Export", and the link button "Open in search" (`/search` with the equivalent query) |
| Default sort | Rank, shown as `ORDER BY Rank ASC`; header clicks sort as 1.3 |
| Sub-tasks | Rows of their own with the parent key shown before the key |
| Inline create | Last row: "Create", per `create-dialog.md` section 2, the type defaulting to the last used (WI-06) |
| Selection | Checkboxes and the bulk change bar as section 6 |
| States | Loading skeleton; empty "No work items yet" with "Create" for those allowed; filters match nothing: "No work items match your filters." with Clear filters; error banner with Try again |

## 8. Linked pages (IN-03)

On the work item, **Linked pages** sits under Linked work items (`work-item-view.md` section 4). It is absent until one exists or **Link page** is used.

| Part | Spec |
|------|------|
| Trigger | The "Link" action button becomes a menu button with two items, "Work item" and "Web page", in Phase 2. The Phase 1 behaviour is "Work item" |
| Heading | "Linked pages", `bodyStrong` |
| Row | 40 px: `ExternalLink` 16 px; the title as a link opening in a new tab with `rel="noopener noreferrer"` (the URL's host when no title); the address in `small`, `text.subtle`, truncated; a hover "…" with "Edit", "Remove link" |
| Add form | Inline, URL* (`http` or `https` only: "Enter a web address starting with http:// or https://."), Title (optional, up to 200 characters), Add, Cancel. Enter adds. Duplicate: "That page is already linked." |
| Edit | The same form, prefilled |
| Remove | At once, with toast "Link removed." and Undo †; no confirmation |
| Permissions | Edit work items to add, edit or remove; everyone who can see the item sees the list |
| History | "{name} linked a page" and "{name} removed a page link" |

## 9. Components used

Table, Text field, Select and multi-select, Date picker, Avatar, Lozenge, Progress bar, Popover, Modal with stepper, Message banner, Toast, Skeleton: all in `components.md`. The query editor is a composite of Text field and the combobox pattern. No new tokens.
