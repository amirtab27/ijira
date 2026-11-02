# Create board, Kanban board settings, delete board (DS-6)

Status: **Ready**. Requirements: SP-04, KB-04, KB-06, KB-07, P-03, P-37; PLAN 5.2. Mockup: `docs/design/mockups/ds6.html#create-board`. BE-6 contract isn't published yet.

**Best effort (P-01).** DS-8 extends Board settings for Scrum in Phase 2 (SC-18 to SC-21).

**Who:** holders of Administer space, and site admins. The menu items are absent for others.

## 1. Create board

**Opens from:** the space's "…" in the sidebar, "Create board", and the board "…" menu. Modal, 600 px. Title "Create board".

| Field | Control | Rule |
|-------|---------|------|
| Board type* | Phase 1: static text "Kanban". Phase 2: Radio group Kanban, Scrum (P-03) | |
| Name* | Text | 1 to 60 †; unique in the space: "This space already has a board with this name." Default "{type} board" |
| Work items* | Radio group: "All work items in {space}" (default); "Only work items matching a filter" | |
| Filter | Shown for the second choice. Multi-line, `font.familyCode`, 3 rows. Helper below | Phase 1 subset (PLAN 5.2) |

**Phase 1 filter helper:** "Use space, type, status, assignee and labels, joined with AND. For example: type = Bug AND labels = cost-savings". Errors from BE show under the field, with the position: "Line 1, column 18: expected a value." In Phase 2 the full query editor (`search.md` section 2) and a saved filter picker (`search.md` section 4.5) replace it.

The first option stores `space = {KEY} ORDER BY Rank ASC` †. Every filter is limited to its own space by BE.

**New board defaults:** three columns, To Do, In Progress and Done, holding statuses of the same names where the space's workflows have them; other statuses go to Hidden statuses (WF-07). Kanban backlog off; sub-filter 14 days.

Footer: Cancel; Primary "Create board". Success: go to the new board; toast "{name} has been created"; sidebar updates. Failure: error at the top, values kept.

## 2. Board settings (Kanban, Phase 1)

**Opens from** the board "…" menu, "Board settings". Modal, 600 px †, title "Board settings". In Phase 2 it is replaced by the settings page in `active-sprints.md` section 7, for both types.

| Section | Controls |
|---------|----------|
| General | Name*; Work items (as Create board) |
| Columns | Sentence "Columns and statuses are set in Configure columns." and a Default button "Configure columns" |
| Kanban backlog (KB-04) | Toggle "Show the first column as a Backlog tab". Helper: "{firstColumn} moves off the board into a Backlog tab." |
| Completed work (KB-06) | Number field "Hide completed work items after" with suffix "days", 1 to 365, default 14. Helper: "Work items in a final status leave the board this many days after they're resolved." |

Footer: Cancel, Save. **No estimation or time-tracking settings** (KB-07).

Turning the Kanban backlog on: nothing is lost; the first column's items move to the Backlog tab, and its tab appears (`tab-bar.md`). Off: they return to the board.

Errors: invalid filter as above; sub-filter outside range: "Enter a number from 1 to 365."

## 3. Delete board (P-37)

**Opens from** the board "…" menu, "Delete board". Modal 400 px.

| Case | Content | Buttons |
|------|---------|---------|
| Allowed | Title "Delete {board}?". "Work items stay in {space}. This board's columns, filters and settings are removed." | Cancel; Danger "Delete" |
| Space's last board | Title "Can't delete {board}". "A space needs at least one board." | Close |
| Active sprint (Phase 2) | Title "Can't delete {board}". "Complete the active sprint first." | Close |

The menu item stays visible in the blocked cases, so the reason is discoverable. It's a soft delete: there's no restore screen (P-47); the items stay in the space.

**After deleting:** go to `/spaces/KEY`, which opens another board; toast "{board} has been deleted". The board leaves the sidebar, stars, recents and saved "last selected board". Others on the board get the not-found page on their next update.
