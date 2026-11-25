# Space page header and tab bar (DS-2)

Status: **Ready**. Requirements: SP-05, KB-01, KB-04, NV-04, P-02, P-03. Mockup: `docs/design/mockups/ds2.html#board`.

**Best effort (P-01).** Structure follows the spec page 4 mockup, except that the tabs it shows but P-02 hides are left out. Measurements and † items are designer assumptions.

**PO decisions:** Releases shows on both board types (P-35). Boards can be deleted by space admins, but never a space's last board (P-37 as relayed by the PM; screens in DS-6).

## 1. Header

Sits at the top of main on every space page, above the view. Padding 24 px left and right, 16 px top. It doesn't scroll away from the tab bar; on board pages the header and tab bar stay fixed, and the view scrolls beneath them.

| Element | Spec |
|---------|------|
| Breadcrumb | Breadcrumbs component, `small`: "Spaces" links to `/spaces`; then the space name as the current item, unlinked (mockup) |
| Title row | 4 px below. `h1`, `pageTitle`: `{spaceName} {boardName}`, as the mockup's "Space name Scrum board". If the board name already starts with the space name, show the board name alone †. Long titles: one line, ellipsis, tooltip |
| Star | Right of the title, gap 8 px. 24 px Icon button, `Star`. Stars the **board**. "Star board" or "Remove star", `aria-pressed` |
| "…" | Right end of the title row. 32 px Icon button "More actions". Items: "Space settings" for site admins and that space's Administrators (DS-3); board items per `kanban-board.md` section 2 (DS-8 adds Scrum ones). Absent if it would be empty |
| Tab bar | 12 px below, full width of main, with a 1 px bottom border `border.default` |

The same header shows on every tab, so switching tabs doesn't move anything. **Tab title:** main view `{boardName} · {spaceName} – {productName}`; other tabs `{tabName} · {spaceName} – {productName}`.

## 2. Which tabs show (P-02, P-03, SP-05, KB-01)

**Tabs follow the selected board.** Board type is on the board, and a space can hold both (P-03). So the tab set is worked out from the board in the URL, never from the space.

| Tab | ID | Label | Route under `/spaces/KEY/boards/ID` | Kanban board | Kanban with backlog on (KB-04) | Scrum board | Available |
|-----|----|-------|-------------------------------------|--------------|-------------------------------|-------------|-----------|
| Summary | `summary` | Summary | `/summary` | Yes | Yes | Yes | Phase 1 (FE-8) |
| Backlog | `backlog` | Backlog | `/backlog` | | Yes | Yes | With KB-04 in Phase 1 (FE-7); for Scrum, Phase 2 (FE-10) |
| Board | `board` | **Kanban board** or **Active sprints** | none: `/spaces/KEY/boards/ID` | Yes, "Kanban board" | Yes, "Kanban board" | Yes, "Active sprints" | Phase 1 (FE-7); Scrum, Phase 2 (FE-11) |
| Reports | `reports` | Reports | `/reports` | Yes (general reports) | Yes (general reports) | Yes (Scrum and general reports) | Phase 3 (FE-15, P-68); `reports-tab.md` |
| List | `list` | List | `/list` | Yes | Yes | Yes | Phase 2 (FE-13) |
| Components | `components` | Components | `/components` | Yes | Yes | Yes | Phase 1 |
| Releases | `releases` | Releases | `/releases` | Yes | Yes | Yes (P-35) | Phase 1 |

The table's order is the default order, and follows SP-05.

**Nothing else is rendered (P-02).** Timeline, Calendar and Forms are backlog; Development is hidden. Reports joins in Phase 3 (P-68). The same rule from `shell.md` section 2 applies between packages: a tab exists only once its view does. So the first Phase 1 build shows only the tabs whose packages have landed.

**Space with no boards.** Can't arise in normal use, as creation makes a board (SP-02) and the last board can't be deleted (P-37). Kept as a fallback for bad data: Summary, List (Phase 2) and Components, under `/spaces/KEY/summary` and so on. The title is the space name alone, and there is no star. Summary is the default. Its body carries a compact Message banner: "This space has no boards yet."

**Selecting a board** in the sidebar always opens its main view, not the tab you were on, because not every tab exists on every board.

**Summary, List, Components and Releases hold space data,** not board-filtered data; their contents are in DS-6 (Summary, Releases), DS-10 (List) and `space-settings.md` section 10 (Components). Their URLs keep the board only so that the tabs stay right.

### URL rules

| Case | Result |
|------|--------|
| Tab isn't valid for this board, such as `/backlog` on a Kanban board with backlog off | Replace with the board's main URL. No message |
| Board ID doesn't exist, or belongs to another space | Shell's not-found page |
| `/spaces/KEY` | See `shell.md` section 6 |
| User lacks access to the space (P-14) | Shell's not-found page (404) |

## 3. Tabs

Page tabs per `components.md`: real links in a `nav` labelled "{spaceName}". Current tab `aria-current="page"`.

| Measure | Value |
|---------|-------|
| Height | 40 px |
| Padding | 8 px left and right; 8 px gap between tabs; the first tab's text lines up with the title |
| Text | `body`, `text.subtle`. Selected: `text.primary`, weight medium |
| Selected | 2 px `brand.primary` underline, overlapping the bar's bottom border |
| Hover | Text `text.primary`, 2 px `border.default` underline |

Tab labels carry no counts or icons, as in the mockup. Weight changes must not change tab width: reserve the medium-weight width.

## 4. More

A Subtle button at the end of the tabs, "More" with `ChevronDown`, opening a Dropdown menu. It is **always shown**, as it holds Customize tabs.

Menu, top to bottom:
1. Tabs that don't fit, in order.
2. Tabs the user has hidden, in order, under the group heading "Hidden".
3. Divider, then "Customize tabs" with `SlidersHorizontal`.

**Overflow.** Measure with a ResizeObserver, reserving room for More. Tabs that don't fit move to More from the end, one at a time. **The current tab is always visible:** it swaps with the last tab that fits, in the bar only.

**A hidden tab opened by URL or from More** shows in the bar while it's current, at the end, without changing the saved choice.

## 5. Customize tabs (SP-05)

Modal dialog, 400 px. Title "Customize tabs". Sentence below, in `body`: "Choose which tabs you see in this space, and their order. This only changes your view."

**Row.** 40 px: `GripVertical` drag handle; a checkbox labelled with the tab name; Icon buttons at 24 px, `ArrowUp` "Move {tab} up" and `ArrowDown` "Move {tab} down", hidden when not applicable. Lists only the tabs valid for the current board.

**The main board tab can't be hidden †,** so nobody loses the way back to their board: its checkbox is checked and disabled, with helper text "This tab is always shown". It can still be moved.

**Footer.** Left: Subtle button "Reset to default". Right: Cancel, Save. Reset applies to the dialog's list, and takes effect on Save.

**Keyboard.** Checkbox and arrow buttons are in normal Tab order, and focus stays on the moved row's button. After a move, a live region says "{tab} moved to position {n} of {total}". Dragging uses the shared drag behaviour, with the arrow buttons as its keyboard path.

**Storage.** Per user, per space †: a saved order and a hidden list of tab IDs, covering all IDs in section 2. Because `board` is one ID for both labels, a user's layout carries between a space's Kanban and Scrum boards. Tabs not valid for a board are skipped. A tab new to the user, such as List arriving in Phase 2, goes into its default position, visible. It affects only that user (SP-05).

| State | Treatment |
|-------|-----------|
| Saving | Save loading; list locked |
| Failed | Error Message banner at the top of the dialog: "Couldn't save your tabs. Try again." Dialog stays |

## 6. States for the header

| State | Treatment |
|-------|-----------|
| Loading | Skeleton: breadcrumb, title and 4 tabs at final sizes; More hidden until the board is known, so that tabs for the wrong type never flash |
| Preferences failed to load | Default tabs and order; Customize tabs stays available |
| Error, space or board load | Shell's server error page in main, without the header |
| Not found, permission denied | Shell's pages. Tab bar isn't shown. Space access returns 404 (P-14). A 403 within a space, such as a settings page, is the destination's own |
| Empty | Each tab's view owns its empty state |

## 7. Data

BE-2 and BE-6 provide the space, its boards with type, and the Kanban backlog setting. The saved tab order is a schema gap named in PLAN.md 5.3. Not yet in `openapi.yaml`.
