# Report rules that the designs left open (†)

For FE-15 and FE-16. The designer marked the calculation rules below with † and asked BE-16 to say which rule it uses. This is what the API does as of 0.18.0. "Differs" marks where the API does not follow the design as written, so the client or the designer can decide.

## What every report does
- **Done** is a final status (`is_final`), dated by the status change, which is the resolved time (P-70, P-20). A work item that leaves a final status is not done again from that moment, and counts again when it re-enters one.
- **Unit** is the board's estimation statistic (SC-20): `meta.unit` is `items`, `points` or `minutes`.
- **Days** are the viewer's local days (`meta.timeZone`). A day's figures are taken at its last millisecond, or now for today.
- **Who counts**: only work items the board's filter shows and the viewer may see (P-14). `meta.boardItemsOnly` is true for every board report. A version is space-wide, so a version report or release burndown covers the version's items on this board only, and `meta.hiddenByBoardFilter` says how many the filter leaves out ("Showing work items on {boardName} only.").
- **Banner**: `meta.lastColumnNotFinal` is true when the board's last column holds a status that is not final; `meta.lastColumnNonFinalStatuses` names them. The banner text is in `charts.md` section 1. The sprint report and Complete sprint follow the last column instead (WF-11), so they can disagree with the other reports on such a board.
- **Sprint membership** is read from `sprint_items` (added and removed moments) and the sprint's real start moment, `sprints.started_at`. A sub-task is in a sprint while its parent is, from the day it exists (A-06). Archived work items leave a report when archived; deleted ones never appear.
- **Warnings**: `meta.warnings` is empty when every figure is exact, and says in words what the history could not answer. See "What history cannot give" below.

## scrum-reports.md
| † rule | What the API does |
|--------|-------------------|
| Estimate changes after the start count in Added or Removed by their difference (2.1) | Yes. `addedEstimate` and `removedEstimate` of each day include increases and decreases to the estimate of work that stayed, so start + added - removed - done = remaining. |
| Scope changes list column "By" (2.3) | **Differs, not provided.** Each day has `addedKeys`, `removedKeys`, `addedEstimate` and `removedEstimate`, but no event list with the time and person. History records who changed an estimate, but `sprint_items` has no actor, so who added or removed a work item cannot be answered exactly. Giving it needs an actor and a time on sprint membership changes (a small migration). Ask the PO or PM whether the column stays. |
| Gap between the lines at sprint end (3) | The client computes it: `remaining` of the last actual point. |
| Velocity default "Last 7 sprints" (6) | `limit` defaults to 7 (1 to 20). Sprints are ordered by completion time. |
| A shared sprint on each board that completes it (6, P-51) | Each board's reports use that board's filter, so each shows its own figures. |
| Epic and release forecast: remaining falls by the average done per sprint over the last 3 completed sprints (7, 8) | Yes. `sprints[]` is the state at the end of each sprint in which the work had a sprint (last 10, oldest first, with what was added and done in that sprint), and `forecast` holds `averageDonePerSprint` over the last 3 closed sprints with work done, `sprintsNeeded`, and up to 6 `remainingColumns`. With fewer than 3 such sprints `sprintsNeeded` and the average are null ("Not enough history to forecast"). |
| Epic and release scope: sub-tasks follow their parent (7, 8) | Yes. Epic membership is replayed from parent history, so work moved into the epic shows from the day it arrived. |
| Version forecast: the average rate of the last 28 days (9) | Yes. `forecast.date` on the release burndown and `forecastDate` on the version report: the day Completed meets scope at the average daily pace of the last 28 days. Null when released, when the series is shorter than 28 days, when nothing was completed in 28 days, or when nothing remains. |
| A version report shows only this board's items (10) | Yes; see `meta.hiddenByBoardFilter` above. |

## general-reports.md
| † rule | What the API does |
|--------|-------------------|
| Cumulative flow: the column a work item was in on that day is where its status was mapped on that day (2) | **Differs.** Board column layouts are not versioned, so a status is placed in the board's **current** column. A change to the columns therefore rewrites earlier days. Status changes themselves are replayed exactly, by status id. Hidden statuses (in no column) are not counted. |
| Control chart rolling average over the last 5 items (3) | The client computes it. `items` are the resolved work items, oldest first, with `leadMinutes` and `cycleMinutes`; the API adds the mean, median and standard deviation over all of them. |
| Cycle time: from the first time the item left the board's first column to a final status; created in a later column starts at creation; reopened items use the latest resolution (3) | Yes. `cycleMinutes` is in minutes (the client shows calendar days). An item that went straight from the first column to a final status has a cycle of 0. `leadMinutes` is creation to resolution. Resolution time is the item's current resolved time. |
| Created vs resolved: reopened and resolved again counts again (4) | Yes for `resolved` and `resolvedKeys`: each entry into a final status counts, and work items loaded without status history count at their resolved time. `unresolvedCreated` (work created in the period and not resolved by the end of the group) uses the current resolved time. |
| Average age: end of the period minus creation, in days; unresolved judged from status history; the Kanban backlog counts (5) | Yes, all three. The mean uses the open work items at the end of each group, and `openCount` is how many. |
| Time tracking default scope: all work on the board, or the active sprint on Scrum boards (6) | **Differs, partly.** The report covers every work item on the board with work logged in the period (`days`, `from`, `to`), as its own row, and sub-tasks are rows of their own rather than rolled up into their parent (TT-07). Scope by sprint or version and the roll-up are not provided yet. |
| User workload: measure "Work items" by default, or "Remaining estimate"; on Scrum boards all open work or one sprint (7) | Each row has both measures (`openCount`, `remainingMinutes`, `originalMinutes`, `storyPoints`), so the client picks. `sprintId` limits it to the open work in one sprint (Scrum only). Epics are left out. |
| Pie chart: "Include done work items" on by default (8) | `scope=all` is the default; `scope=open` leaves out final statuses. |
| Pie slices in the natural order of the field, the no-value slice named by the field (7) | Yes, since 0.19.0: statuses in the board's column order, priorities and resolutions in their configured order, custom selects in option order, names A to Z, the no-value slice last. |
| Cumulative flow bands drill to their work items | `GET /boards/{id}/reports/cumulative-flow/items?date&columnId` (on demand, capped at 500 keys). |

## reports-tab.md and charts.md
Empty-state wording, the data table state and the 5-minute refetch are the client's. The summary view (`GET /boards/{id}/reports`) gives counts that match a hand count: items, open, done, completed sprints.

## What history cannot give (reported, not approximated)
- Status changes recorded before migration 0016 are matched to statuses **by name**. If that status was renamed before, the old change has no status and `meta.warnings` says so.
- Custom-field estimates are replayed by the field's current name; after renaming the estimate field its earlier changes are not matched and every day uses the current value. History cannot say that a name was once an earlier name, so there is no warning.
- A sub-task that moved to another parent mid-sprint is replayed with its current parent.
- Who added or removed a work item from a sprint (see above) and the board's earlier column layouts are not recorded.

## Dashboards (dashboards.md †)
Name 1 to 80 characters and unique among your own dashboards ignoring case; description up to 300; gadget title up to 60; at most 20 gadgets per dashboard (409 `TOO_MANY_GADGETS`); a new gadget goes to the top of the column with the fewest gadgets, the first on a tie; the first dashboard is not made the default; deleting a group makes dashboards shared with it private to their owners (as for filters, P-58); a viewer can copy a dashboard they can see into their own (private, not the default). Refresh on focus after 5 minutes and Dashboard as the first For you tab are the client's.
