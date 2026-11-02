# Active sprints and Scrum board settings (DS-8)

Status: **Ready**. Phase 2. Requirements: SC-09 to SC-14, SC-18 to SC-21, WF-07 to WF-09, A-08, A-12, A-13, P-02, P-07, P-17, P-26. Mockup: `docs/design/mockups/ds8.html`. BE-12 contract isn't published yet.

**Best effort (P-01).** Measurements and † items are designer assumptions from general knowledge of Jira Cloud. Option lists marked † (card colour modes, swimlane modes, extra card fields) are best effort and open to correction at the side-by-side review.

**Reuses `kanban-board.md`** for columns (section 3), the card (section 4), drag and drop (section 5) and swimlanes (section 7), including the P-26 status lozenge in multi-status columns and the last-column tick (P-07). This page gives only what Scrum changes or adds. Configure columns is `configure-columns.md`, the same dialog.

**Route:** `/spaces/KEY/boards/ID` on a Scrum board, tab "Active sprints". **Tab title:** `Active sprints · {boardName} · {spaceName} – {productName}`.

## 1. Layout

| Part | Spec |
|------|------|
| Sprint bar | Below the tab bar, padding 16 px 24 px 0: the sprint selector or name, goal, time left and the Complete button (section 2) |
| Toolbar | Under the sprint bar, same padding and style as `kanban-board.md` section 2 (section 3 below) |
| Board | As `kanban-board.md` section 1, showing only the selected sprint's work items that also match the board's filter |

## 2. Sprint bar (SC-09, SC-10)

| Part | Spec |
|------|------|
| Sprint name | `pageTitle` text, the sprint's name. With **one** active sprint it is plain text. With **several** (parallel sprints on, SC-09 and A-12) it is a Select button with `ChevronDown`: options are the active sprints by name with their dates; the choice persists per user per board and appears in the URL as `?sprint=ID` |
| Dates and shared | `small`, `text.subtle`: "26 Oct – 30 Oct". "from {board}" link for a shared sprint (SC-07) |
| Time left | Right side, `small`: "{n} days remaining", counting working days left including today (SC-21). Last day: "Ends today". After the end date: "Ended {n} days ago" in `danger.default` with `TriangleAlert`; a sprint doesn't close by itself |
| Goal | Second line when set, `Target` icon and the goal, one line with tooltip |
| Complete sprint | **Primary** button, for Manage sprints holders only (on a shared sprint, any sharing board's, per the PO). Opens the dialog in `backlog.md` section 8 |

Under 1,000 px the time left moves under the name.

**No active sprint.** The page body shows `Zap`, "No active sprint", and "Start a sprint from the Backlog to see it here." Manage sprints holders also get a Default button "Go to Backlog". The toolbar and board are absent.

**Several active sprints, none chosen.** The first by start date is selected.

## 3. Toolbar (SC-10)

Left to right:

| Control | Spec |
|---------|------|
| Search | "Search board", as the Kanban board |
| Assignees | Avatar group filter, as the Kanban board |
| Quick filters | Toggle buttons, one per quick filter in settings (section 7), in settings order. Active ones combine with AND with each other and with the other controls. Absent when none are defined |
| Group | Dropdown "Group: {choice}": **None**, **Assignee**, **Epic**, **Sub-task**, and **Queries** when swimlane queries are defined in settings. Persisted per user per board. Each choice drives the lanes (section 5) |
| Clear filters | Subtle button, only when anything above is active |
| Right end | "…" More actions: Configure columns, Board settings, Create board, Delete board, each only for those allowed (`board-admin.md`). **No Release** (Kanban only), **no insights, no feedback** (P-02) |

The Kanban board's "Filter" popover (Type, Label and the rest) isn't on Scrum boards: the backlog toolbar's four dropdowns are `backlog.md` section 2, and on the sprint board quick filters take their place. †

## 4. Columns and cards (SC-11, SC-12, SC-13)

**Column header (SC-11).** Name, in `columnHeader` style, then the count of cards in the column after the toolbar filters, for example "IN PROGRESS 4". With toolbar filters on, "IN PROGRESS 2 of 4". WIP limits from Configure columns apply as on Kanban (header turns red over the limit). The status category is not shown on the header.

**Card.** The Kanban card (`kanban-board.md` section 4) with these Scrum changes. The elements, in order, are: summary, epic tag, type tile and key, status lozenge only in multi-status columns (P-26, A-13), due date with the overdue rule, priority, estimate, assignee.

| Element | Spec |
|---------|------|
| Estimate | The badge from `backlog.md` section 3.2 at the card's bottom right before the assignee, in the board's statistic (SC-20). Absent for issue count. This replaces "Absent on Kanban" |
| Last-column tick | `CircleCheck` 16 px, `success.icon`, from the last column alone (P-07) |
| Warning | `TriangleAlert` and red date when due today or earlier and not in a final status (A-08, P-17) |
| Flagged | `surface.flagged` and the `Flag` icon |
| Colour | A 4 px stripe on the card's left edge when a colour mode is set (section 7.5). The colour is never the only carrier of meaning: the mode's value is in the card tooltip, "{mode}: {value}" |
| Extra fields | Up to three more fields chosen in settings (section 7.6), one per line in `small` under the summary as "{label}: {value}"; empty values leave the line out |
| Sub-tasks | Shown as cards in their own right with the parent key before the key |

**Click or Enter** opens the side panel (SC-13); `?item=KEY`. Drag changes status as `kanban-board.md` section 5 and doesn't change the sprint. A card in the last column stays on the board until the sprint completes.

## 5. Swimlanes (SC-14)

As `kanban-board.md` section 7, with one addition and one rule restated.

| Group | Lanes |
|-------|-------|
| None | No lanes |
| Assignee | One per person with cards, A to Z, **"Unassigned" last** |
| Epic | By epic rank, **"No epic" last** |
| Sub-task | Each parent with sub-tasks on the board, then "Other work items" last |
| Queries | One lane per swimlane query defined in settings, in settings order, then "Everything else" last. A card matching several queries shows in the first |

Lane header counts the cards: "{n} work items". Collapse state persists per user per board. Lanes with no cards after filters are left out, as on the Kanban board.

## 6. Page states

| State | Treatment |
|-------|-----------|
| Loading | Sprint bar live; 4 skeleton columns with 2 skeleton cards each |
| Sprint has no cards | Columns show the KB-03 empty text, "No work items. Create a work item to get started." Sprint items are added from the Backlog, so there is no inline create on this page |
| Filters match nothing | The Kanban message "No work items match your filters." with "Clear filters" |
| Hidden statuses hold sprint items | Link "{n} work items in hidden statuses" to Configure columns, for those allowed (WF-07) |
| Viewer | Read-only as on Kanban |
| Live update | Within 5 s (N-LIVE). A sprint started on the Backlog appears here; one completed elsewhere shows "No active sprint" and the live region says "{sprint} was completed." |
| Errors, no access, deleted board | As `kanban-board.md` section 9 |

## 7. Board settings (SC-18 to SC-21)

From Phase 2 the Kanban board settings modal (`board-admin.md` section 2) is replaced, for both board types, by a **page**. It keeps the Phase 1 content as its first sections.

**Route:** `/spaces/KEY/boards/ID/settings/{section}`. `/settings` goes to `general`. **Opens from** the board "…" menu, "Board settings". **Tab title:** `{section} · {boardName} settings – {productName}`. **Who:** holders of Administer space, site admins, and the board's administrators (7.1). Others get the 403 page. Configure columns also opens for board administrators; **Delete board and Create board stay Administer space only** (P-37), and **Release** stays Administer space only (P-46).

Frame as `space-settings.md` section 1: shell sidebar stays; settings nav 200 px with "Back to board" first, heading "Board settings", then the sections below as rows; page up to 960 px with the breadcrumb "Spaces / {space} / {board} / Settings". **Sections shown:**

| Section | Scrum | Kanban |
|---------|-------|--------|
| General | Yes | Yes |
| Columns | Yes | Yes |
| Swimlanes | Yes | No (Kanban uses the toolbar Group only) |
| Quick filters | Yes | Phase 2 also; returns with P-44 |
| Card colours | Yes | Yes |
| Card layout | Yes | Yes |
| Estimation | Yes | No (KB-07) |
| Working days | Yes | No |

Each section saves by itself with its own Save (Default button, disabled until something changes); "Saved" status text beside it for 3 s. Leaving with unsaved changes asks "Discard changes?". Failed save: error banner at the top of the section, values kept.

### 7.1 General (SC-18)

Form, 600 px.

| Field | Spec |
|-------|------|
| Name* | As Create board, unique in the space |
| Board administrators | Multi user picker, "Add people" placeholder. Board administrators can open these settings and Configure columns for this board only. Helper: "They can't delete the board or release it." Deactivated users stay shown, greyed, removable |
| Work items* | Radio group as Create board: "All work items in {space}" or "Only work items matching a filter", and the filter field below. In Phase 2 the filter is the full query editor with autocomplete (DS-10); an invalid query is refused with the position under the field, "Line 1, column 18: expected a value." The Scrum board's sprint contents are also limited by this filter |
| Kanban only | Kanban backlog toggle and Completed work number, as `board-admin.md` section 2 |

Changing the filter shows a confirmation when it would drop work items out of an active sprint: "{n} work items in the active sprint no longer match this filter and will leave the board." Cancel; Primary "Save filter".

### 7.2 Columns

The sentence "Columns and statuses are set in Configure columns." and a Default button "Configure columns" (same dialog). No other controls.

### 7.3 Swimlanes (SC-19)

| Part | Spec |
|------|------|
| Base swimlanes on | Radio group †: "Assignees", "Epics", "Sub-tasks", "Queries", "No swimlanes". The choice sets what the toolbar's Group starts as for people who haven't picked their own |
| Queries table | Shown when "Queries" is chosen. Rows of Name* and Query* (a query-language filter, validated as in 7.1), draggable by `GripVertical` with Move up and Move down buttons for the order. "Add swimlane" Default button. Row "…" Delete. Always followed by the fixed row "Everything else", which can't be removed |

Name 1 to 60 characters, unique on the board.

### 7.4 Quick filters (SC-19)

Table: Name*, Query*, Description (optional), draggable for order as above. "Add quick filter" Default button, row "…" Edit, Delete. Name 1 to 40 characters, unique. Query validated as 7.1; error "Line 1, column 18: expected a value." Empty: `Filter`, "No quick filters yet", "Quick filters appear as buttons on the board and backlog." Max 20 †.

### 7.5 Card colours (SC-19)

| Part | Spec |
|------|------|
| Colour cards by | Radio group †: "None" (default), "Priorities", "Work types", "Assignees", "Epics", "Queries" |
| Queries table | Shown for "Queries": rows of a colour swatch Select (the six palette colours from `foundations.md` plus grey), Query*; ordered, the first match wins |
| Preview | A sample card with the stripe, so the effect is visible; the stripe uses colours whose contrast against white is at least 3:1 |

### 7.6 Card layout (SC-19)

Two tabs, "Backlog" and "Active sprints" (a Kanban board shows only "Board"). Each tab: a list of up to **3** extra fields, each row a Select of field names (assignee-independent fields such as Labels, Due date, Fix versions, Components, Story points, Reporter, and custom fields from Phase 2) with `X` to remove, and "Add field" Default button, disabled with the helper "A card can show up to 3 extra fields." at 3. Fields already used are excluded from the Selects. The key, summary, assignee, priority, status and estimate are always shown and not listed.

### 7.7 Estimation (SC-20)

| Part | Spec |
|------|------|
| Estimation statistic | Radio group: "Original time estimate" (default for new Scrum boards, PO), "Story points", "Issue count", and "Custom field", which shows a Select of the numeric custom fields (required with it) |
| Effect | Sprint header totals, card badges and the backlog estimate badges follow it. Helper under the control: "Sprint totals and the estimate shown on work items use this." |
| Time tracking | Toggle "Track time on this board". Helper: "Turns the time tracking bar and Log work on or off for work items on this board." When off, those controls leave the work item view for items shown on the board |

Changing the statistic doesn't change stored values; Message banner on change: "Existing estimates stay as they are. Only what's shown changes."

### 7.8 Working days (SC-21)

| Part | Spec |
|------|------|
| Working days | Seven Checkboxes, Monday to Sunday, default Monday to Friday. At least one must stay ticked: "Pick at least one working day." |
| Non-working dates | Table of dates with an optional name, "Add date" opens a date picker with the name field; row "…" Delete. Past dates are listed greyed; list is ordered by date |
| Use | Helper: "Working days set the end date of sprint durations and the days remaining." The sprint duration presets and the "days remaining" count use them, and burndown will in Phase 3 |

## 8. Components used

Everything comes from `components.md`; composites are the sprint bar and the settings frame. No new tokens.
