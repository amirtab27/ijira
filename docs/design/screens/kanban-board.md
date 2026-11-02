# Kanban board (DS-6)

Status: **Ready**. Requirements: KB-01 to KB-05, KB-07, SC-11 to SC-14 (shared card and lanes), WF-07 to WF-10, WI-06, N-LIVE, N-PERF, N-A11Y, P-02, P-03, P-07, P-17, P-26, A-08, A-13. Mockup: `docs/design/mockups/ds6.html#board`. BE-6 contract isn't published yet.

**Best effort (P-01).** Measurements and † items are designer assumptions; Jira's board wasn't available for reference.

**Scrum's Active sprints (DS-8) reuses sections 3 to 7** and adds its own toolbar items, estimates and sprint rules.

**Route:** `/spaces/KEY/boards/ID`. Header and tab bar per `tab-bar.md`. **Tab title:** `{boardName} · {spaceName} – {productName}`.

## 1. Layout

| Part | Spec |
|------|------|
| Toolbar | Below the tab bar, padding 16 px 24 px, 32 px controls, 8 px gaps. Fixed with the header |
| Board | Padding 0 24 px 24 px. Columns in a row at `layout.boardColumnWidth`, gap `layout.boardColumnGap`. Scrolls sideways when wider than main. Each column fills the remaining height and scrolls by itself |

## 2. Toolbar (KB-02)

Left to right:

| Control | Spec |
|---------|------|
| Search board | Search field, 200 px, "Search board". Filters cards by key, summary and labels, in the browser, as the user types |
| Assignees | Avatar group filter, 24 px, up to 6 then "+N". People with cards on this board, then "Unassigned". Toggles combine with OR |
| Filter | Default button "Filter" with `ListFilter`; count Tag when active, such as "Filter 2". Popover with multi-selects: Type, Label, Epic, Priority, Fix version †. Combine with AND across fields |
| Custom filters | **Absent in Phase 1** (P-02): quick filters are defined in board settings in Phase 2 (SC-19, DS-8). See the report to the PM |
| Group | Dropdown "Group: {choice}": None, Assignee, Epic, Sub-task; custom fields in Phase 2. Persisted per user per board |
| Clear filters | Subtle button, only when anything above is active |
| Right end | "…" More actions: Release (`release.md`); Configure columns (`configure-columns.md`); Board settings, Create board, Delete board (`board-admin.md`). Each item only for those allowed; the button is absent if empty |

Search, assignees and Filter state live in the URL query, so a filtered board can be shared (NV-04). No-match state per section 9.

The board's own saved filter (set in Board settings) decides which items are on the board at all; the toolbar narrows within it.

## 3. Columns (SC-11, WF-07, WF-10)

| Part | Spec |
|------|------|
| Column | `surface.sunken`, `radius.container`, padding 8 px |
| Header | 32 px, padding 4 px. `columnHeader` style: name, then count, as "IN PROGRESS 4". Limits at right, `small`: "Max 5", or "Min 2 · Max 5" |
| WIP breach (WF-10) | Count over max, or under min: header background `danger.subtleBg`, text `danger.subtleText`, and a `TriangleAlert` 16 px with tooltip and `aria-label` "Over the limit of {n}" or "Under the minimum of {n}". The move itself is never blocked |
| Cards | Stacked, 8 px apart |
| Inline create | At the column's bottom: shows on column hover or focus, and always on touch screens. Creates in the column's first status (see section 6) |
| Empty (KB-03) | Compact Empty state centred near the top: `Inbox` on a neutral circle, then "No work items. Create a work item to get started.", then the inline create, shown at all times here |

Counts are the cards in the column after board filter and sub-filter, before toolbar filters †; with toolbar filters on, the header reads "IN PROGRESS 2 of 4".

**Columns edited on the board (WF-08, Simplified mode, Administer space).** The header's name is Inline edit, and a header "…" offers Rename, Set limits, Move left, Move right, Delete. A final "+" Icon button after the last column, labelled "Add column", adds an empty column at the end. All rules and messages are `configure-columns.md`'s. In Advanced mode none of this shows on the board.

## 4. Card (SC-12, P-26)

White, `radius.container`, padding 12 px, `shadow.card`. Width fills the column.

```
Summary, body, up to 3 lines, then ellipsis
[Epic tag]                                      (row only if epic)
[tile] KEY  [STATUS lozenge]       [!] 30 Oct  [prio] [avatar 24] [tick]
```

| Element | Spec |
|---------|------|
| Summary | `body`, `text.primary` |
| Epic tag | Tag, epic colour, epic name truncated at 160 px |
| Type and key | 16 px tile; key in `small`, `text.subtle`. No strikethrough (that is P-18's backlog rule) |
| Status lozenge | Only when the column holds several statuses: `configure-columns.md` section 7 |
| Due date | `small`. If due today or earlier and not final (A-08, P-17): `TriangleAlert` 16 px and date in `danger.default`, `aria-label` "Overdue, due {date}". Absent when no due date |
| Priority | 16 px icon, tooltip |
| Assignee | 24 px avatar, or unassigned avatar |
| Last-column tick | `CircleCheck` 16 px, `success.icon`, `aria-label` "In the last column". From the last column alone (P-07), never from category or final flag |
| Flagged | Background `surface.flagged`, and a `Flag` 16 px in `danger.default` before the key, `aria-label` "Flagged" |
| Estimate | **Absent on Kanban** (KB-07). DS-8 adds it for Scrum |
| Sub-task | Parent key in `small` after the key †, as "PTB-40 /" before its own key |

**States.** Hover: `surface.hovered` over white (flagged stays yellow). Focus: ring. Selected, while its side panel is open: 2 px `brand.primary` border. Dragging: section 5. Saving after a move: the card stays put, with `aria-busy`.

**Click or Enter:** opens the item in the side panel (SC-13), `?item=KEY`. The panel's content is `work-item-view.md`'s.

**Card "…"** †, 24 px, shows on hover or focus at the top right: "Move to" (submenu of columns, then statuses in multi-status columns, only allowed ones), "Add flag" or "Remove flag", "Copy link". This is also the keyboard alternative to drag.

## 5. Drag and drop (SC-13, WF-09)

Shared behaviour from `components.md`, with these board rules:

| Situation | Treatment |
|-----------|-----------|
| Lift | Card follows the pointer with `shadow.overlay` and 2° tilt †; a placeholder of the same height stays. Under reduced motion, no tilt |
| Allowed column, one target status | Column background `brand.selectedBg` while over it; placeholder shows where it will land |
| Allowed column, several statuses (WF-09) | The column's body splits into stacked drop zones, one per allowed status: 2 px dashed `border.focus`, `radius.container`, with the status lozenge centred. Hovered zone fills `brand.selectedBg` |
| Column with no allowed transition | Greyed: 50% opacity, cursor `not-allowed`; `aria-disabled` in the keyboard path |
| Same column | Reorders by rank |
| Drop | Optimistic move under 300 ms (N-PERF). The status change follows `work-item-view.md` section 6, including validators (the dialog opens; Cancel returns the card) and resolution on a final status |
| Over a WIP limit | Allowed; header turns red. Live region adds "{column} is over its limit." |
| Failure | Card returns, toast `workItem.moveFailed` |

Keyboard path, live-region wording and touch rules: `components.md`.

## 6. Inline create on the board (WI-06)

Field per `create-dialog.md` section 2, type defaulting to the last used, else Task. The item is created in the workflow's initial status. If the column's first status differs, iJIRA then applies the transition to it if allowed; if not, the item lands in its initial status's column, with toast "{key} was created in {status}." The created card appears at the column's bottom and is focused.

## 7. Swimlanes (SC-14)

When Group isn't None, columns are split into lanes across the whole board width. Column headers stay at the top, once.

| Part | Spec |
|------|------|
| Lane header | 32 px, full width, `ChevronDown` or `ChevronRight`; then avatar and name, the epic tag, or parent key and summary; then "{n} work items" in `small`. Click toggles. `aria-expanded` |
| Order | Assignee: A to Z, **"Unassigned" last**. Epic: by epic rank, then "No epic" last. Sub-task: each parent with sub-tasks on the board, then "Other work items" last |
| Collapsed lanes | Persisted per user per board |
| Drag across lanes | Changes status only; it doesn't change the lane's field. Dropping into another lane is refused †: those cells are greyed |
| Empty lane cells | Blank; no empty state |

Lanes with no cards after filters are left out.

## 8. Kanban backlog tab (KB-04)

When the board setting is on (`board-admin.md`), the **first column leaves the board** and its statuses' items show on `/spaces/KEY/boards/ID/backlog`. The board then starts at the second column.

| Part | Spec |
|------|------|
| Toolbar | Same as section 2, without Group |
| Section "Kanban board" | Collapsible, collapsed by default, header "Kanban board" and count; rows of items in the board's first column, read-only order |
| Section "Backlog" | Header "Backlog" and count; rows ranked; inline create at the bottom |
| Row | 40 px: tile and key; summary; epic tag; status lozenge, interactive; due date with the overdue rule; priority; assignee. Key struck through in a final status (P-18) |
| Drag | Reorder within Backlog; drag up into "Kanban board" moves it onto the board |
| Row "…" | "Move to Kanban board", "Move to top", "Move to bottom" — the keyboard path |
| Empty Backlog | "Your backlog is empty." with inline create |

**Moving onto the board** applies a transition to the first status of the board's first column; if not allowed, the action is hidden for that item. Click a row: side panel. `J` and `K` move between rows.

## 9. States

| State | Treatment |
|-------|-----------|
| Loading | Toolbar live; 3 skeleton columns with 2 skeleton cards each, at final sizes |
| No columns visible | Can't arise: a board has at least one column |
| Board filter matches nothing | Columns show their KB-03 empty state |
| Toolbar filters match nothing | Columns stay; a compact Message banner above them: "No work items match your filters." with "Clear filters" |
| Hidden statuses hold items | Not on the board (WF-07). Administer space holders see a small link at the toolbar's right: "{n} work items in hidden statuses", opening Configure columns |
| Load error | Shell's server error in main, header and tab bar stay |
| No access | Shell's not-found (P-14) |
| Viewer | Read-only: no drag (cards are focusable but not draggable), no inline create, no card "…" items except Copy link |
| Live update (N-LIVE) | Others' changes appear within 5 s. A card moving under someone else's action animates over `motion.medium`. During the user's own drag, updates wait until the drop. A card the user is viewing in the side panel updates in place |
| Board deleted while open | Next update or action: shell's not-found page |

**Tablet.** Columns keep 270 px; the board scrolls sideways; long-press to drag.
