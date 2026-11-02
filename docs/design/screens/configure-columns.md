# Configure columns, and the card status lozenge (DS-5, critical)

Status: **Ready**. Requirements: WF-07, WF-08, WF-10, WF-11, KB-03, SC-12, P-07, P-22, P-26, A-13; PLAN 5.6, scenario 8. Mockup: `docs/design/mockups/ds4-5.html#columns`. BE-6 contract isn't published yet.

**Best effort (P-01).**

## 1. Opening

From the board's "…" menu, "Configure columns", for Administer space holders; board admins join in Phase 2 (SC-18). Modal, 800 px wide, 90% high; URL `?dialog=columns` †. Absent for others. Same dialog for Scrum boards in Phase 2.

## 2. Layout

| Part | Spec |
|------|------|
| Title | "Configure columns" |
| Mode | Radio group: "Simplified: one status per column" and "Advanced: several statuses per column" |
| Note | `small`: "The last column counts as complete for the board." (WF-11) |
| Columns area | Scrolls sideways. Each column 220 px, `surface.sunken`, `radius.container`, 8 px gap and padding. End: Default button "Add column" |
| Hidden statuses | Below, full width, heading "Hidden statuses", with sentence: "Work items in these statuses don't appear on the board." |
| Footer | Depends on mode; below |

**Default board:** three columns, To Do, In Progress and Done, each holding its status (P-22). Nothing else is offered: a status appears only if it's in a workflow used by the space.

## 3. Column

| Element | Spec |
|---------|------|
| Header | `GripVertical`; name, Inline edit, max 40 †, stored as typed and shown in uppercase in the board; "…" with Move left, Move right, Delete |
| Limits (WF-10) | Compact number fields "Min", "Max". Blank means none. Max below min: "Max can't be less than min." Helper: "A breach turns the header red. It doesn't block moves." |
| Statuses | Status chips stacked: `GripVertical`; lozenge; item count in `small`; and Tag "Final" for final statuses |
| Last column | Tag "Complete" † on the header; moves when the order changes |

Delete sends its statuses to Hidden; never removes them. With items there: "{n} work items leave the board." At least one column must remain: Delete absent on the last.

**Moving statuses.** Drag a chip between columns or Hidden, with the shared drag behaviour. **Keyboard path:** chip's "Move to" menu lists columns and Hidden; column's Move left and right reorder. Live region: "{status} moved to {column}".

## 4. Modes (WF-08)

| | Simplified | Advanced |
|---|-----------|----------|
| Column holds | 1 status | 1 or more |
| Drop on an occupied column | Refused; drop zone is greyed, tooltip "Simplified mode allows one status per column." | Allowed |
| Applies | At once, for each change. Footer: Close | **Only on Publish.** Footer: Cancel, Primary "Publish". Banner "Changes apply to everyone once published." |
| Direct editing on the board | Yes (DS-6) | No: the board's column headers are plain |

**Switching.** Simplified to Advanced: free, nothing changes. Advanced to Simplified with a multi-status column: refused, with "{column} holds {n} statuses. Leave one per column first." Unpublished changes: "Discard your changes?"

**Adding a column** never creates a status, in either mode: statuses are site-wide and only site admins create them (US-05). The new column starts empty and takes one from Hidden. No status available: its body reads "No hidden statuses. Add statuses to the workflow first." With a link to `/spaces/KEY/settings/workflows`. An empty column is allowed; it's the KB-03 empty state on the board †.

## 5. Warnings

Shown inline at the place they apply. None blocks, as P-07 allows all of them.

| Case | Text | Where |
|------|------|-------|
| Last column holds a non-final status | "Work items in {status} show a green tick but get no resolution, as {status} isn't final." | Under the last column |
| A final status isn't in the last column | "{status} is final, but not in the last column. Items here get a resolution without counting as complete." | Under that chip |
| Last column is empty | "Nothing can count as complete until this column has a status." | Under it |
| Status hidden with items | Count on the chip. Hidden panel heading has "({n} work items)" | Hidden panel |

The first of these is expected behaviour (PLAN 2.5). It is a note, not an error.

## 6. States

Loading: skeleton columns. Load error: banner in the dialog, Close only. Publish failure: banner, dialog stays. Another admin published: "This board's columns changed. Reload to see the latest." Live updates change the board only after applying. Under 1024 px the dialog is full width, and the columns scroll sideways.

## 7. Card status lozenge (P-26, A-13, SC-12)

**Rule, for DS-6 and DS-8.** A card shows a status lozenge **only when its column currently holds more than one status.** So the seeded board (P-22) never shows it; QA proves it with a fixture (PLAN 7.1).

| Aspect | Spec |
|--------|------|
| Place | Card's bottom row, before the key †, 4 px gap |
| Form | Non-interactive Lozenge, colour by category only (P-07). Truncates at 120 px, with tooltip |
| Green tick | Unrelated: last column alone (P-07, SC-12). Both can show together, such as a blue lozenge and a tick, when an In Progress status is in the last column |
| Both board types | Applies on Kanban too (A-13) |
| Change | When an admin publishes, cards update on next board data, with no animation. Moving a status out so that one remains removes the lozenges |

Drop zones and greyed columns (WF-09) are specified with the board, in DS-6, with `components.md`'s shared behaviour.
