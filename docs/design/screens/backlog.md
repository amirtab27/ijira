# Scrum backlog and sprint dialogs (DS-7)

Status: **Ready**. Phase 2. Requirements: SC-01 to SC-09, SC-15, SC-16, SC-17 (data only), WI-06, P-02, P-07, P-09, P-17, P-18, P-19, A-06, A-07, A-11, A-12. Mockup: `docs/design/mockups/ds7.html`. BE-11 contract isn't published yet.

**Best effort (P-01).** The requirements give the elements, not the layout. Measurements and † items are designer assumptions from general knowledge of Jira Cloud. The spec text listing SC-03's menu actions wasn't available in the plan, so the sprint menu below is Jira's usual set and the four toolbar dropdowns are a best-effort choice; both are open to correction at the side-by-side review.

**Extends `kanban-board.md` section 8** (the Kanban backlog tab): rows, toolbar and drag are the same family. This page gives what Scrum adds. Scrum's tab bar and routes are `tab-bar.md`'s.

**Route:** `/spaces/KEY/boards/ID/backlog`, on Scrum boards. **Tab title:** `Backlog · {boardName} · {spaceName} – {productName}`. Side panel by `?item=KEY`, as on the board.

## 1. Layout

Toolbar (section 2), then a single scrolling list of **sprint sections** in order, then the **Backlog section**. Padding 0 24 px 24 px, sections 16 px apart. The toolbar stays fixed under the tab bar. No right-hand epic panel and no insights toggle (P-02).

| Order | Section |
|-------|---------|
| 1 | Active sprints (more than one only when parallel sprints are on, SC-09), in start order |
| 2 | Future sprints, in the order set by the user (section 4) |
| 3 | Backlog: every item of the board's filter that is in no sprint and not in a closed sprint's finished set |

Closed sprints aren't listed here; their list belongs to Phase 3 (SC-17). Epics never appear as rows, because they aren't placed in sprints (A-06); they show as tags and in the Epic filter. Sub-tasks aren't rows of their own: they sit under their parent (section 5).

## 2. Toolbar (SC-01)

Left to right, 32 px controls, 8 px gaps, same style as `kanban-board.md` section 2.

| Control | Spec |
|---------|------|
| Search | Search field 200 px, "Search backlog". Filters by key, summary and labels in the browser |
| Assignees | Avatar group filter, up to 6 then "+N" (SC-01), then "Unassigned". Toggles combine with OR |
| Four dropdowns | Multi-selects with a count Tag when active: "Epic", "Type", "Label", "Fix version" †. Combine with AND |
| Quick filters | A row of Toggle buttons, one per quick filter defined in board settings (SC-19, DS-8). Absent when the board has none. Active ones combine with AND |
| Clear filters | Subtle button, only when anything above is active |

Filters hide rows without changing any sprint or rank. Each section header then reads "{n} of {m} work items" instead of the plain count, and a section with no matches shows "No work items match your filters." The filters last until the page is left.

## 3. Sprint section

A section is a header, rows, and an inline create row.

### 3.1 Sprint header (SC-02)

Row of 48 px, background `surface.sunken`, radius `radius.container` on top, full width.

| Part | Spec |
|------|------|
| Toggle | `ChevronDown` or `ChevronRight`, whole header toggles on click except the controls; `aria-expanded`. Collapsed state persists per user per board. Default open |
| Name | `sectionTitle`. Click to rename (Inline edit) for Manage sprints holders; Enter saves, Esc cancels. Name is required, 1 to 100 characters |
| Dates | `small`, `text.subtle`: "26 Oct – 30 Oct" (the copy.md pattern "Sprint 3 · 26 Oct – 30 Oct (87 work items)" is this name, dates and count in one line). A future sprint without dates shows "No dates" with an "Add dates" link button that opens Edit sprint |
| State tag | Active: Tag "Active", `brand` colours. Future: none |
| Shared (SC-07) | Link "from {board}" in `small` after the dates, when the sprint is owned by another board. Opens that board's backlog |
| Count | "({n} work items)" in `small`, `text.subtle` |
| Goal | Second line when set, `small`, `text.subtle`, one line truncated with tooltip, prefixed `Target` icon 16 px. Header grows to 64 px |
| Avatars | Avatar group 24 px of assignees in this section, up to 5 then "+N" |
| Totals | Three small count Tags by status category, right of the avatars: To Do (grey), In Progress (blue), Done (green) lozenge colours (P-07: by category). Each shows the estimate sum by the board's estimation statistic (SC-20): original estimate (the default for new Scrum boards) as "3d 2h" in TT-02 format, story points as "12", issue count as the item count. `aria-label` "To Do: 12", and so on. A zero total shows "0" ("0m" for time) |
| Action button | Future sprint: Default button "Start sprint". Active sprint: Default button "Complete sprint". Both for Manage sprints holders only, absent for others. Whether the board page promotes "Complete sprint" to Primary is DS-8's decision |
| "…" menu | Icon button "More actions", section 4 |

Order of the right side: avatars, totals, action button, "…". At widths under 1,000 px the avatars hide first, then the totals.

**Start sprint disabled.** When parallel sprints are off and another sprint is active (SC-09), the button is disabled with the tooltip "Complete {sprint} before starting another sprint." and `aria-disabled` (still focusable). When parallel sprints are on it is always enabled. This setting is a site setting (A-12); the server refuses a second start when it is off, and the screen shows that refusal too if the setting changed while the page was open.

### 3.2 Rows

The row is the one in `kanban-board.md` section 8, 40 px, plus the elements below. Left to right:

| Element | Spec |
|---------|------|
| Selection checkbox | Appears over the type tile on hover, focus, or when anything is selected. Checkbox is 16 px |
| Tile and key | 16 px type tile, key in `small`. **Struck through only in a final status (P-18)** |
| Flag | `Flag` 16 px in `danger.default` before the key when flagged; the row background is `surface.flagged` |
| Summary | `body`, truncated, takes the free space. Hover shows the full text in a tooltip |
| Epic tag | Epic colour, name truncated at 160 px |
| Status lozenge | Interactive, by category (P-07); menu of transitions allowed to the user. Sub-task lozenge the same |
| Due date | `small`. Red with `TriangleAlert` and `aria-label` "Overdue, due {date}" when due today or earlier and not in a final status (A-08, P-17) |
| Priority | 16 px icon, tooltip |
| Estimate | Badge, radius full, 24 px high, min width 24 px, `surface.sunken`. Shows the board's statistic: original estimate (the default) "2h" or "1d 4h" in TT-02 format (P-28 bare numbers aren't shown), or story points "5". Empty shows "–". Click to edit in place (Inline edit with number or duration input). Absent when the statistic is issue count (SC-20). Estimated-in-sprint total is in the header |
| Assignee | 24 px avatar or the unassigned avatar; click opens the picker with "Assign to me" |
| "…" | Icon button, 24 px, shows on hover or focus, section 6 |

**Sorting.** Rows follow rank only; there are no sort controls (A-07). New items go to the bottom (A-07). "Ranked by priority" (SC-04) is kept by hand with drag, as in Jira.

**Click or Enter on a row:** opens the side panel. Clicking a control inside the row doesn't. `J` and `K` move between rows; `X` toggles selection of the focused row †.

### 3.3 Sub-tasks under a parent (A-06)

A parent with sub-tasks shows a `ChevronRight` before its tile and a `small` text after the summary: "{n} sub-tasks". Click expands, collapsed by default and not persisted. Expanded sub-task rows are indented 32 px, same elements without checkbox, drag handle or estimate editing, in rank order within the parent. A sub-task can't be moved on its own: it always goes with its parent (A-06). If a sub-task is selected nothing happens; the parent is the selectable unit.

When a sub-task's parent is in no sprint, the sub-task isn't in the Backlog list as a row either, it only shows under its parent.

### 3.4 Inline create (WI-06)

Last row of every sprint section and of the Backlog: a Subtle button "Create" with the `Plus` icon. It becomes the inline create field from `create-dialog.md` section 2. The type defaults to the last used, else Task; the Epic type isn't offered here (A-06). The item is created in that sprint, or in the backlog, at the bottom (A-07), and the field stays open for the next one. The created row is focused when the field closes.

### 3.5 Empty states

| Section | Treatment |
|---------|-----------|
| Empty sprint | Dashed 2 px `border.default` box, `radius.container`, 80 px high, centred `small` text: "Plan your sprint: drag work items here from the Backlog, or create new ones." Inline create stays below it. It is also a drop target (section 6) |
| Empty Backlog | `Inbox` icon, "Your backlog is empty." and "Create work items here to plan them into sprints." Inline create below |
| No sprints at all | The Backlog section alone. Its header has the "Create sprint" button. For others, no button |
| Whole list empty | Same as Empty Backlog; plus a single line for Manage sprints holders: "Create a sprint to start planning." |

## 4. Sprint menu (SC-03) †

The "…" menu of a sprint header, for Manage sprints holders (absent for others, so the menu button is hidden).

| Item | Behaviour |
|------|-----------|
| Edit sprint | Opens the dialog in 4.1 |
| Move to top | Future sprint only. Moves it to the first future position |
| Move to bottom | Future sprint only. Moves it to the last future position. The sprint order is the sprint's `position` |
| Delete sprint | Danger item. Future sprints only; absent on an active sprint, which is completed instead |

`Move to top` and `Move to bottom` are the keyboard alternative to dragging a sprint header, and are disabled with a tooltip at that end. A sprint header can also be dragged by its `GripVertical` handle, which shows on hover of the header, within the future sprints.

For a **shared sprint** (SC-07) owned by another board, Edit sprint, Move to top, Move to bottom and Delete sprint are absent: only the owning board changes them. Start sprint and Complete sprint stay for Manage sprints holders on any board that shares the sprint; only the owning board edits, reorders or deletes it.

### 4.1 Edit sprint dialog

Modal, 600 px. Title "Edit sprint". The same fields as Start sprint (section 7), without the work item sentence, so Name*, Duration, Start date, End date, Goal. Footer: Cancel; Primary "Update".

| Case | Treatment |
|------|-----------|
| Active sprint | Start date is read-only; end date is editable; the duration select is absent |
| Future sprint, no dates | Duration "Custom" and both dates empty. Both dates are optional on a future sprint; they become required when the sprint starts |
| Validation | End date must be after the start date: "The end date must be after the start date." Name required: "Enter a sprint name." |

### 4.2 Delete sprint dialog (SC-03)

Confirmation, 400 px. Title "Delete {sprint}?". Body: "The {n} work items in it return to the backlog." (zero items: "This sprint is empty.") Footer: Cancel; Danger "Delete sprint". Success: toast "{sprint} was deleted." Deleting returns every item, including sub-tasks, to the backlog at their current rank, at the top of the Backlog section in their previous order †.

## 5. Create sprint (SC-06)

Primary location is the **Backlog section's header**, a Default button "Create sprint" at its right, for Manage sprints holders. There is no dialog: the click creates a future sprint at once, named by the pattern "{spaceKey} Sprint {n}" (A-11), for example "PTB Sprint 4", where n is one more than the highest number already used in the space. It appears as the last future sprint, with its name in edit mode so it can be renamed straight away. Toast "{sprint} was created." If it fails: toast "Couldn't create the sprint. Try again." The same pattern names the "New sprint" in section 8.

## 6. Drag, multi-select and Move to (SC-05)

Shared behaviour is `components.md`'s drag and drop. Rules here:

### 6.1 Selecting

| Action | Result |
|--------|--------|
| Click a row's checkbox | Toggles that row |
| Ctrl/Cmd+click a row | Toggles that row |
| Shift+click a row | Selects the range from the last selected row, within one section |
| Space on a focused row | Toggles it |
| Shift+Up, Shift+Down | Extends the selection by one row |
| Esc, or click on empty space | Clears the selection |

Selected rows use `brand.selectedBg` with the checkbox shown. A **selection bar** appears at the bottom of the viewport, 48 px, `surface.default`, `shadow.overlay`, centred, while anything is selected: "{n} selected", a Select button "Move to…", and a Subtle button "Clear". The `aria-live` region says "{n} work items selected". The selection can span sections. Collapsing a section or filtering rows away keeps the hidden ones selected and the bar says "{n} selected ({k} hidden)".

### 6.2 Drag

| Situation | Treatment |
|-----------|-----------|
| Lift | The row (or all selected rows, stacked) follows the pointer with `shadow.overlay`; a count badge shows when more than one. Under reduced motion no tilt. Dragging an unselected row drags just that row and clears the selection |
| Over rows | A 2 px `brand.primary` line shows where the row will land |
| Over a section header or the empty-sprint box | The whole section gets a 2 px `border.focus` outline; the drop adds to the section's bottom |
| Over a collapsed sprint's header | Same; the section doesn't expand |
| Drop | Optimistic move under 300 ms (N-PERF); the rank saves in the background. Failure returns the rows and shows toast "Couldn't move the work items. Try again." |
| Filtered view | A row dropped between two visible rows is ranked between them; hidden rows keep their place relative to each other |
| Sub-tasks | Move with their parent (A-06) |
| Dropping in the active sprint | Allowed with no confirmation. The new items count toward the sprint's totals at once. Toast "{n} work items moved to {sprint}." |

### 6.3 Move to and the keyboard path

The row "…" menu, the context menu (right click on a row, or the Menu key), and the selection bar's "Move to…" all give:

| Item | Result |
|------|--------|
| Move to | Submenu: each active and future sprint by name, then "Backlog". Disabled for the row's own section. For a selection spanning sections it moves them all |
| Move to top, Move to bottom | In the row's current section |
| Add flag, Remove flag | Single row, or "Flag" all selected |
| Copy link | Single row only |
| Open in new tab | Single row only |

The context menu on a selection acts on every selected row; on an unselected row it acts on that row alone.

Space on a focused row lifts it for keyboard drag per `components.md`: Up and Down move it by one row and across section borders, Space drops it, Esc cancels. The live region says "Moved {key} to position {n} in {sprint}".

**Permissions.** Reordering within a list is for those who can edit the work item. Moving items between sprints and the backlog is for Manage sprints holders only. Without the right, rows are focusable but not draggable, and the move items are absent.

## 7. Start sprint dialog (SC-08)

Opens from a future sprint's "Start sprint" button. Modal, 600 px. Title "Start sprint".

| Part | Spec |
|------|------|
| Sentence | "{n} work items will be included in this sprint." (n counts the sprint's items and their sub-tasks) |
| Required line | "Required fields are marked with an asterisk" |
| Sprint name* | Text field, prefilled with the current name |
| Duration* | Select: "1 week" (default, A-11), "2 weeks", "3 weeks", "4 weeks", "Custom" |
| Start date* | Date picker, default today. The past is allowed † |
| End date* | Date picker. Picking a preset computes it from the start date; changing either date by hand sets Duration to "Custom". Changing the start date recomputes the end while a preset is chosen |
| Sprint goal | Optional multi-line field, 500 characters, counter shown past 400 |
| Footer | Cancel; Primary "Start" |

**What a preset computes.** The end date is the last working day of the n-th week, using the board's working days (SC-21). "1 week" from Monday 26 Oct ends on Friday 30 Oct; "2 weeks" on Friday 6 Nov. If the start is mid-week, the n-th week runs seven days from the start and the end is the last working day on or before it. The end date stays editable.

| State | Treatment |
|-------|-----------|
| End not after start | Field invalid: "The end date must be after the start date." Start disabled |
| Name empty | "Enter a sprint name." |
| Empty sprint | Allowed; the sentence reads "0 work items will be included in this sprint." |
| Another sprint active, parallel off | The button is disabled (3.1) so the dialog doesn't open. If the server refuses a start because of a race: error at the top of the dialog, "Another sprint is already active. Complete it before starting this one.", nothing changed |
| Not a Manage sprints holder | The button is absent. A direct call is refused by the server (403); the dialog shows the shell's permission message at the top |
| Submitting | Primary loading; closing blocked; fields locked |
| Failure | Error at the top; nothing changed |
| Success | Close; the sprint becomes Active and moves into the Active group; toast "{sprint} started." with the link "Go to Active sprints" |

## 8. Complete sprint dialog (SC-15, SC-16)

Opens from an active sprint's "Complete sprint" button. Modal, 600 px. Title "Complete {sprint}". "Complete" counts only **items in the board's last column** (P-07, SC-16); status category and final flag don't count.

Content, in order:

| Part | Spec |
|------|------|
| Summary | Two lines: "{d} work items were completed." and "{o} work items are open." (counts include sub-tasks). A line "No work items are open." with no destination when o is zero |
| Shared note | When the sprint is shared (SC-07): Message banner, info: "This sprint is shared with {boards}. Only work items from {thisBoard} are moved." |
| Moves | "Open sub-tasks move with their parent." shown when any open sub-task sits under an open parent (P-09) |
| Move open work items to | Select*, shown when o is above zero. Options: the future sprints by name in order, "New sprint" (creates the next name by the A-11 pattern, as a future sprint, section 5), "Backlog", and other active sprints when parallel sprints are on. Default: the first future sprint if there is one, otherwise "New sprint" †. The spec check "3 open work items, New sprint" creates a sprint holding exactly those 3 (SC-15) |
| Item list | Collapsible "Show open work items", up to 50 rows then "and {m} more": tile, key, summary, status lozenge |
| Footer | Cancel; Primary "Complete sprint" (loading while submitting) |

### 8.1 Blocked case (P-09, P-19, SC-16)

A sprint can't complete while **an open sub-task sits under a parent that is in the last column**. "Open" means the sub-task is not in the board's last column (P-19). The dialog checks when it opens and again when the user submits (others may have changed things).

| Part | Spec |
|------|------|
| Banner | Message banner, danger, at the top: "Can't complete {sprint}. {n} open sub-tasks have a parent that is already in {lastColumn}." |
| Help line | "Move each sub-task to {lastColumn}, or move its parent back, then try again." |
| List | Table, 40 px rows, up to 50 then "and {m} more": sub-task tile and key (link, new tab), summary, status lozenge, "Parent {parentKey}" link. Grouped by parent |
| Select and item list | Absent |
| Footer | Cancel renamed "Close"; Primary "Complete sprint" disabled with `aria-disabled` and the tooltip "Resolve the open sub-tasks first." |

The same screen appears when the server refuses a submit for this reason; the rows come from the error's list.

A sprint whose open sub-tasks all sit under open parents isn't blocked; they move with those parents (P-09).

### 8.2 Other states

| State | Treatment |
|-------|-----------|
| Loading counts | Skeleton lines and a skeleton Select for up to 400 ms, then the content |
| Not a Manage sprints holder | The button is absent |
| Submitting | Primary loading; closing blocked |
| Failure | Error at the top: "Couldn't complete the sprint. Try again."; nothing changed |
| Success | Close; the sprint leaves the page; moved items appear in the destination (its section expands if collapsed); toast "{sprint} completed. {d} done, {o} moved to {destination}." (When none were open: "{sprint} completed. {d} done."). The closed sprint and its membership are kept (SC-17); no screen lists them in this build |

## 9. Page states

| State | Treatment |
|-------|-----------|
| Loading | Toolbar live; three skeleton sections (header and four rows each) at final sizes |
| Filters match nothing | Each section keeps its header and shows its own "No work items match your filters." and a Message banner is not repeated; Clear filters in the toolbar |
| Load error | The shell's server error in the main area; header and tab bar stay |
| No access, deleted board | The shell's not-found page (P-14, P-37) |
| Viewer | Read only: no checkboxes, no drag, no inline create, no sprint buttons or menu, no estimate editing. Rows still open the side panel |
| Live update (N-LIVE) | Others' changes appear within 5 s. A row moved by someone else animates over `motion.medium`. During the user's own drag, updates wait for the drop. A sprint started or completed elsewhere moves or removes its section, with a live-region message "{sprint} was started." or "{sprint} was completed." If it was open in a dialog: the dialog's primary action refuses with the error from the server and the dialog stays |
| Tablet | Rows keep their layout; long press starts a drag; the selection bar and "Move to" give the other path |
| Keyboard | Tab enters the list as one stop; Up and Down move between rows and headers; Left and Right collapse and expand a header or a parent; Enter opens |

## 10. Components used

Button, Select, Date picker, Text field, Inline edit, Avatar group, Tag, Lozenge, Menu, Modal, Message banner, Toast, Skeleton and the drag and drop behaviour: all in `components.md`. This page adds only composites (sprint header, row, selection bar), built from them. No new tokens.
