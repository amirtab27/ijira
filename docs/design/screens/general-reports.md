# General reports (DS-11, RP-03)

Status: **Ready**. Requirements: RP-03, RP-05, SC-20, TT-01 to TT-07, WF-07, KB-04, P-68, P-70, P-20, P-14. Mockup: `docs/design/mockups/ds11.html#cfd`, `#pie`. BE-16 contract isn't published yet.

**Best effort (P-01).** Jira's report screens were not available. Calculation rules the spec leaves open are marked † and need BE-16 to document the rule it uses.

**PO decision (relayed):** these reports show on Scrum and Kanban boards, built after the Scrum reports (P-68).

All use `charts.md` for frame, plot anatomy, drill-through, accessibility and states. Routes are under `/spaces/KEY/boards/ID/reports/`. Each page starts with the navigation of `reports-tab.md` section 2.3. **Counts are work items** unless a report says otherwise (the board's statistic applies only to the Scrum reports and to the time-based ones named here). Data is the board's: the items its saved filter selects, with archived items left out (P-43).

**Range selector (shared).** Select "Period", 180 px: "Last 7 days", "Last 14 days", "Last 30 days" (default unless the report says), "Last 90 days", "Last 365 days", and "Custom range", which opens two Date pickers (From, To), at most 365 days apart: "Choose a range of 365 days or less." Days end at the end of today in the user's time zone (N-TZ). Query `range=30` or `from=&to=`.

## 1. Cumulative flow diagram

**Route:** `reports/cumulative-flow`. Default range 30 days.

**Purpose.** How many work items sit in each column over time, so that queues and bottlenecks show as widening bands.

**Options.** Period; Multi-select "Columns" (default all of the board's columns); Checkbox "Include backlog", only when the board has the Kanban backlog on (KB-04): adds the backlog as the first band, with the name "Backlog".

| Aspect | Spec |
|--------|------|
| Frame | Title "Cumulative flow diagram". Subtitle "Work items in each column · {range}" |
| X | One point per day at the end of the day, in the user's time zone |
| Y | Work items, 0 up |
| Bands | Stacked areas, **last column at the bottom, first at the top**, solid fill, 2 px `surface.default` gap between bands and a 2 px line at each band's top edge. Hidden statuses (WF-07) aren't in any band; a note under the subtitle says "{n} work items are in hidden statuses and aren't shown." with a drill link |
| Band colours | With exactly three columns: first `chart.todo`, middle `chart.inProgress`, last `chart.done`. With any other number: `chart.series.1` to `7` from the first column to the next-to-last, and the last column always `chart.done` (colour follows the column, so deleting a middle column doesn't repaint the others while it exists) |
| Labels | Each band's column name at the right edge, inside the margin, when the band there is at least 16 px tall; otherwise the legend carries it |
| Legend | Columns, in the bands' vertical order (last at the bottom of the list), as buttons with `aria-pressed` that hide a band |
| Tooltip | The date; one row per column with its count; a Total row |
| Tiles | "Work items" (total on the last day), "Not done" , "Done" (last column, final status by resolved time P-70), "Average work in progress" (average of the middle columns across the range, to one decimal) |

Band edges give the **column of each item at the end of that day**; the column is where the item's status was mapped on that day †, so a change to the board's columns doesn't rewrite earlier days.

**Drill.** A point inside a band opens the work items in that column at the end of that day. The count is the band's height.

**Data table.** Columns: Date, one per column (count), Total. 

| State | Treatment |
|-------|-----------|
| Empty | `ChartArea`, "Nothing to show for this period", "No work items were on this board in this period." |
| One column | A single band; no gap |
| Many columns | More than 7 columns: first 6 plus a folded "Other columns", `chart.other`, except the last column which stays `chart.done` |
| Over 400 days | Aggregated weekly (charts.md 8) |

## 2. Control chart

**Route:** `reports/control-chart`. Default range 30 days.

**Purpose.** How long work takes from start to done, how consistent that is, and which items were outliers.

**Options.** Period; Multi-select "Work types" (default all); Checkbox "Show rolling average" (default on).

| Aspect | Spec |
|--------|------|
| Frame | Title "Control chart". Subtitle "Cycle time in days for work items resolved in {range}" |
| X | Resolved date (P-20, P-70) |
| Y | Cycle time in days, to one decimal, 0 up. Title "Days" |
| Dots | One per work item resolved in the range: circle 8 px, `chart.single`, 2 px ring. Overlapping dots stay visible through the ring |
| Average | A dashed `chart.guideline` line at the mean, labelled at the right "Average {n} days" |
| Rolling average | A 2 px solid `chart.series.2` line over the last 5 resolved items †, and a band of one standard deviation either side at 10% `chart.band`. Off with the checkbox |
| Legend | Work item, Average, Rolling average, Standard deviation |
| Tiles | "Resolved" (count, drills), "Average", "Median", "Standard deviation", all in days |
| Limit | Over 1,000 dots shows the most recent 1,000 and a banner "Showing the 1,000 most recent work items." |

**Cycle time †.** From the first time the item left the board's first column to the time it reached a final status, in calendar days. An item that was created in a later column starts at its creation. Items resolved and reopened use the latest resolution. BE-16 documents this.

**Drill.** A dot opens **that one work item** in the side panel (`work-item-view.md`), not a list: the segment is one item, so the count and the list always agree. The tiles drill to lists.

**Keyboard.** The plot is one stop. Left and Right walk the dots by resolved date (ties by key); the tooltip reads "PTB-61, Show the weekly total. Resolved 29 Oct. 6.5 days."; Enter opens the item.

**Data table.** Columns: Resolved, Key (link), Summary, Work type, Cycle time (days). Ordered by resolved date.

| State | Treatment |
|-------|-----------|
| Empty | `ChartScatter`, "Nothing resolved in this period", "Work items appear here once they reach a final status." |
| One dot | No rolling average or band; the average line equals the dot; tile "Standard deviation" reads an en dash |

## 3. Created vs resolved

**Route:** `reports/created-vs-resolved`. Default range 30 days.

**Purpose.** Whether work is arriving faster than it is finished.

**Options.** Period; Select "Group by" with Daily, Weekly, Monthly (default Daily up to 30 days, Weekly above, and the choice sticks); Checkbox "Show cumulative totals".

| Aspect | Spec |
|--------|------|
| Frame | Title "Created vs resolved". Subtitle "Work items created and resolved {by day, week or month} · {range}" |
| Lines | **Created**: `chart.series.2` (orange), 2 px solid, with a circle marker (shown when 14 points or fewer). **Resolved**: `chart.done` (green), 2 px solid, with a **square** marker, so shape differs |
| Wash | Between the two lines, a 10% fill in the colour of the higher line |
| Y | Work items, 0 up. Cumulative on: the running total over the range |
| X | Period starts: "28 Oct", weeks as "Week of 26 Oct", months as "Oct 2026" |
| Labels | Each line's last value at the right |
| Legend | Created, Resolved |
| Tiles | "Created", "Resolved" (both over the range), "Difference": "{n} more created than resolved", "{n} more resolved than created" or "Equal", with the sign and words, never colour alone |

Created is by creation time. Resolved is **reaching a final status** (P-70), counted at its resolved time; an item reopened and resolved again counts again †.

**Drill.** A point opens the items created or resolved in that period, for the focused series (the drill header says which). Up and Down switch series.

**Data table.** Columns: Period, Created, Resolved, Difference, and with cumulative on, Created total and Resolved total.

| State | Treatment |
|-------|-----------|
| Empty | `ChartLine`, "No activity in this period", "No work items were created or resolved." |

## 4. Average age

**Route:** `reports/average-age`. Default range 90 days.

**Purpose.** How long unresolved work has been waiting.

**Options.** Period (Last 30, 90 (default), 180, 365 days); Select "Group by": Weekly (default), Monthly.

| Aspect | Spec |
|--------|------|
| Frame | Title "Average age". Subtitle "Average age in days of unresolved work items at the end of each {week or month}" |
| Bars | One column per period, `chart.single`, at most 24 px, 4 px rounded top, 2 px gaps. Value at the tip when 12 or fewer columns; otherwise on hover and in the table |
| Y | Days, 0 up. Title "Days" |
| Tiles | "Average age now" (days), "Oldest unresolved" (age in days and its key as a link), "Unresolved work items" (count, drills) |
| Reference | None |

**Definitions †.** Age is the end of the period (or now) minus the creation date, in days. **Unresolved** means not in a final status at that moment (P-70), judged from status history. Work items in the Kanban backlog (KB-04) count, as they are on the board's filter.

**Drill.** A column opens the work items unresolved at the end of that period, with an extra column "Age (days)".

**Data table.** Columns: Period ending, Average age (days), Unresolved work items.

| State | Treatment |
|-------|-----------|
| Empty | `Timer`, "Nothing unresolved", "Every work item on this board is done." |
| Partial period | The last column is labelled "now" in the table and tooltip |

## 5. Time tracking report

**Route:** `reports/time-tracking`. Default scope "All work items on this board", or the active sprint on a Scrum board †.

**Purpose.** Estimates against time spent and remaining, per work item (TT-03, TT-07).

**Options.** Select "Scope": "All work items on this board", "Sprint" (Scrum only; then a Sprint select as in `scrum-reports.md` 1), "Version" (then a Version select); Checkbox "Show sub-tasks" (default off: sub-tasks roll up into their parent, TT-07); Refresh.

**This report's table is the data alternative:** it is always shown and the "Show data table" button is absent.

| Aspect | Spec |
|--------|------|
| Frame | Title "Time tracking report". Subtitle "Original estimate, time spent and time remaining · {scope}" |
| Tiles | "Original estimate", "Time spent", "Time remaining", and "Against estimate": spent plus remaining minus the original, as "{x} over", "{x} under" or "On estimate" with the `TriangleAlert` icon when over. All in duration form (TT-02, such as "2w 4d 6h") |
| Chart | "Estimate and actual by work item". Horizontal stacked bars for up to 10 work items with the largest difference, largest first: **Spent** `chart.done` plus **Remaining** `chart.inProgress`, with a 2 px `chart.marker` tick at the **Original estimate** (as the Progress bar's time variant, `components.md`). X axis is hours; labels are keys. Subtitle under the title says "{n} of {m} work items, largest difference first." Legend: Spent, Remaining, Original estimate |
| Table | 40 px rows, below the chart |

| Column | Width | Content |
|--------|-------|---------|
| Work item | Rest, min 240 px | Chevron to expand sub-tasks (if the item has them), type tile, key as link, summary. A sub-task row is indented 24 px |
| Assignee | 56 px | 24 px avatar |
| Original estimate | 120 px | Duration form; en dash when none |
| Time spent | 120 px | Duration form |
| Time remaining | 120 px | Duration form |
| Against estimate | 144 px | "{x} over" with `TriangleAlert`, "{x} under", "On estimate", or en dash when no original estimate |

A parent row shows its own time and, in `small` under it, "{x} including sub-tasks" (TT-07). The last row is a total row in bold. Sorting is by key; the headers sort by Enter (this is the one report table that sorts, as it is a list).

Time uses the site's hours-per-day and days-per-week (TT-01); durations are minutes in the API.

| State | Treatment |
|-------|-----------|
| Empty | `Clock`, "No time tracked", "Log work on work items to see this report." |
| No estimates | Banner "{n} work items have no original estimate." with a drill link |
| Kanban board | Available; work is logged on items even though Kanban has no time settings (KB-07) |

## 6. User workload

**Route:** `reports/user-workload`.

**Purpose.** How much open work each person holds.

**Options.** Select "Measure": "Work items" (default †) or "Remaining estimate"; on Scrum boards, Select "Include": "All open work on this board" (default) or "A sprint" (then Sprint select). Refresh.

| Aspect | Spec |
|--------|------|
| Frame | Title "User workload". Subtitle "Open work items by assignee" or "Remaining estimate by assignee" |
| Bars | Horizontal, one row per person, 28 px rows, bar at most 24 px, label at left (avatar 24 px and name, 200 px, ellipsis, tooltip), stacked **To Do** (`chart.todo`) and **In Progress** (`chart.inProgress`) by status category, 2 px gap, 4 px rounded at the end. Total at the tip, in `small` |
| Order | Total descending; "Unassigned" always last; the top 15 people, then "Other ({n} people)" in `chart.other`. With the Remaining estimate measure the unit is hours, tooltip and table in duration form |
| Axis | Light vertical gridlines; no value labels inside segments |
| Legend | To Do, In Progress |
| Tiles | "People with open work", "Open work items", "Unassigned work items" (drills) |

**Open** means not in a final status (P-70). Weekly capacity (US-03) isn't shown here; the capacity comparison belongs to the future team dashboard (D-05, BACKLOG).

**Drill.** A segment opens that person's open items in that category; the person's name opens all their open items. 

**Data table.** Columns: Person, To Do, In Progress, Total, with the unit in each heading.

| State | Treatment |
|-------|-----------|
| Empty | `Users`, "No open work", "Work items that aren't done show up here by person." |
| Deactivated person | Kept, with the greyed avatar and "(Deactivated)" (Avatar rules) |
| No estimates | Banner as charts.md 3, for Remaining estimate |

## 7. Pie chart

**Route:** `reports/pie-chart?by=status`.

**Purpose.** The board's work items split by one field.

**Options.** Select "Group by": Status, Assignee, Priority, Work type, Reporter, Resolution, Component, Fix version, Labels, Epic (default Status); Checkbox "Include done work items" (default on †, off leaves out final statuses, P-70); Refresh.

| Aspect | Spec |
|--------|------|
| Frame | Title "Pie chart: {field}". Subtitle "Work items by {field}" |
| Shape | A donut: outer diameter up to 320 px, inner radius 55%, centred in the plot; centre text "{n}" in `pageTitle` and "work items" in `small` |
| Slices | Clockwise from 12 o'clock, in the **natural order** of the field (workflow order for statuses, the space's order for priorities, A to Z for names), not by size. 2 px `surface.default` gap, colours `chart.series.1` to `7`, then **Other** in `chart.other` |
| None | Work items with no value form a slice named by the field: "Unassigned", "No priority", "No epic", "No resolution" and so on. It uses `chart.other` with a 45° hatch, so that it differs from Other |
| Direct labels | Outside each slice of 3% or more: name, count and share, "In Progress 17 (14%)", with a 1 px `text.subtle` leader line. Smaller slices are only in the list |
| List | At the right of the donut (below it under 1024 px), a list that is also the legend: swatch, name, count, share. Each entry is a button: hover or focus highlights its slice, Enter drills |
| Tiles | "Work items" (total, drills) and "Groups" (number of slices) |

**Multi-valued fields.** Labels, components and fix versions count an item once for each of its values, so the counts can add up to more than the total. A `small` note under the subtitle says so: "Work items with several values are counted once for each." Shares are of the board's work items.

**Status.** Slices for statuses use series colours, not category colours: several statuses can share a category, so category colour would be ambiguous. The name is always printed.

**Drill.** A slice or list entry opens its work items.

**Keyboard.** Left and Right walk the slices clockwise; Enter drills; the list's buttons are also Tab stops.

**Data table.** Columns: {Field}, Work items, Share. A total row.

| State | Treatment |
|-------|-----------|
| Empty | `ChartPie`, "No work items to show", "Nothing on this board matches." |
| One value | A full ring, one label |
| More than 7 | First 7 by natural order plus "Other ({n} groups)" |
| Field with no values | One slice for None |
