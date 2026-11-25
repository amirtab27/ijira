# Scrum reports (DS-11, RP-02)

Status: **Ready**. Requirements: RP-02, RP-05, SC-17, SC-20, SC-21, SC-09, SC-07, P-68, P-70, P-20, P-52, P-09. Mockup: `docs/design/mockups/ds11.html#burndown`, `#sprint-report`, `#velocity`. BE-16 contract isn't published yet.

**Best effort (P-01).** Jira's report screens were not available. Calculation rules that the spec leaves open are marked † and need BE-16 to document the rule it uses; none is a product decision unless listed in the DS-11 report.

**PO decisions (relayed):** every chart follows the board's estimation statistic (SC-20) and shows its unit; mid-sprint scope changes show in the burndown; Scrum boards only for the reports in this file.

All reports here use `charts.md` for frame, plot anatomy, units, drill-through, accessibility and states. Routes are under `/spaces/KEY/boards/ID/reports/`. Scrum boards only: on a Kanban board these URLs redirect to the reports home (`reports-tab.md`). Each page begins with the navigation of `reports-tab.md` section 2.3.

## 1. Sprint selector (shared)

Burndown, burnup and sprint report use a Select "Sprint", 280 px, with the sprints of this board: **active sprints first** (all of them, SC-09), then completed sprints, newest first. Future sprints aren't listed. Each option: name, dates ("26 Oct – 30 Oct"), and a Tag "Active" or "Completed". A shared sprint (SC-07) shows "from {board}". Default: the active sprint; with parallel sprints, the one with the earliest end date †; with none active, the last completed sprint. Query `sprint=ID`.

**No sprints at all, or none active or completed:** the page shows the Empty state "No sprints to report on", `ChartLine` (page variant), "Start a sprint to see this report." with a link "Go to Backlog".

## 2. Burndown chart

**Route:** `reports/burndown?sprint=`. **Tab title:** `Burndown chart · {boardName} – {productName}`.

**Purpose.** How much work is left in the sprint, day by day, and whether it is on pace.

**Frame.** Title "Burndown chart: {sprint}". Subtitle "Remaining {unit} · 26 Oct – 30 Oct". Options: Sprint select, Refresh.

### 2.1 Summary figures

Five tiles, each naming the unit, each drilling:

| Tile | Value | Drills to |
|------|-------|-----------|
| At the start | Scope when the sprint started | Items in the sprint at the start |
| Added | Work added after the start, shown "+16 story points" | Items added |
| Removed | Work removed after the start, "−8 story points" | Items removed |
| Done | Work that reached a final status in the sprint | Items done in the sprint |
| Remaining | Not done now (active) or at completion | Items not done |

Start plus added, minus removed, minus done equals remaining; the tiles say it in their `aria-label`s and the data table repeats it. Estimate changes after the start count in Added or Removed by their difference †.

### 2.2 Plot

| Aspect | Spec |
|--------|------|
| X | Dates from the sprint's start day to its end day, one tick per working day (SC-21), with non-working days as bands (charts.md 4) |
| Y | Remaining work in the unit, from 0 to the larger of the start scope and the highest point, rounded up to a clean step |
| Remaining | A **step line**, `chart.single`, 2 px solid: it drops when an item reaches a final status (at its resolved time) and rises when work is added or an item reopens. Ends at "now" for an active sprint, or at completion for a completed one, with an end marker and its value as a label |
| Guideline | Dashed `chart.guideline`, a straight line from the start scope on the first working day to 0 on the last working day, level across non-working days |
| Today | Hairline with "Today", for an active sprint |
| Scope-change markers | Section 2.3 |

**Done is dated by resolved time (P-20, P-70).** An item that was in a final status before the sprint started doesn't count in it.

### 2.3 Marking scope changes (PO answer)

Work added, removed or re-estimated after the sprint's start is marked **on the chart, on the list below it, and in the data table**, so no channel depends on colour.

| Change | Marker on the plot | Meaning |
|--------|--------------------|---------|
| Added | Upward triangle, 10 px, `chart.scope`, on the x-axis baseline under the day, with a label "+8" in `small`, `text.primary`, above it | Work items added to the sprint on that day, total in the unit |
| Removed | Downward triangle, same | Work items removed |
| Estimate changed | Diamond, same | An item's estimate changed |

Several changes on one day share one marker per type, labelled with the net amount. If markers would overlap, labels are dropped and the tooltip and list carry the numbers. Where the marker sits, a 1 px dotted `chart.scope` line rises to the step in the remaining line. Each marker is 24 px hit area and is part of the keyboard walk: after the line's point for that day, the next Down key press visits the day's markers (charts.md 6.1). Enter drills to the items.

The legend shows the three markers with their shapes: "Added to the sprint", "Removed from the sprint", "Estimate changed". A marker is hidden when no such change exists.

**The "Scope changes" list.** Under the legend, a section with `sectionTitle` "Scope changes" and a count: "{n} changes after the sprint started". A table, 40 px rows, first 5 then "Show all":

| Column | Content |
|--------|---------|
| When | Date and time in the user's zone, "29 Oct, 10:40" |
| Work item | Type tile, key as link, summary (ellipsis) |
| Change | "Added to the sprint", "Removed from the sprint", "Estimate changed from {a} to {b}" |
| Amount | "+8", "−3", "+2" with the unit in the heading |
| By | Avatar and name † |

Empty: `small`: "No work was added or removed after the sprint started." The list isn't shown at all before the sprint has started, and is part of the page's data, so it has no separate toggle.

### 2.4 Data table

Rows per day of the sprint. Columns: Date, Remaining ({unit}), Guideline ({unit}), Done, Added, Removed, Estimate change, Note. "Note" holds "Non-working day", "Today" or "Sprint ended". Done, Added and Removed values link to their items.

### 2.5 States

| State | Treatment |
|-------|-----------|
| Empty sprint | A sprint with no work: `TrendingDown`, "Nothing to burn down", "This sprint has no work items." |
| No statistic values | Sprint has items but all lack the statistic: banner of charts.md 3, and the chart shows a flat line at 0 |
| Sprint just started, no changes | Chart shows the flat remaining line and the guideline; no markers; scope list says none |
| Sprint ended with work left | Remaining line ends at its value; the Remaining tile reads "Not completed" instead of "Remaining" |
| Not found, no access | Shell's pages; a sprint ID not on this board redirects to the default sprint, silently |

**Keyboard.** As charts.md 6.1. Left and Right move by working day; the focused day's tooltip reads, for example, "Thu 29 October. Remaining 56 story points. Guideline 60. Done 8. Added 5."

## 3. Burnup chart

**Route:** `reports/burnup?sprint=`. Same frame, selector, summary tiles and scope-change handling as the burndown, with these differences.

| Aspect | Spec |
|--------|------|
| Subtitle | "Work done and total scope in {unit} · 26 Oct – 30 Oct" |
| Tiles | "Scope at the start", "Scope now" (start plus added, minus removed), "Done", "Left to do" (scope minus done). Each drills |
| Lines | **Total scope**: `chart.single`, 2 px solid step line that rises when work is added, falls when removed. **Work done**: `chart.done`, 2 px solid step line, rising from 0. **Guideline**: dashed `chart.guideline` from 0 to the scope at the start across the working days |
| Y | From 0 to the larger of the highest scope and the guideline end, clean step |
| Markers | Same shapes, colours and list as the burndown; the list is the same component |
| Legend | Total scope, Work done, Guideline, and the markers |
| Label | Both lines' last values as direct labels at the right: "Scope 128", "Done 94" |

Done is final status by resolved time (P-70). Table columns: Date, Total scope, Work done, Guideline, Added, Removed, Note.

**Gap between the lines.** When the sprint ends, the vertical distance between the lines is the work not completed; a bracket and label "34 {unit} not completed" at the right end shows it for a completed sprint †.

## 4. Sprint report

**Route:** `reports/sprint-report?sprint=`. **Tab title:** `Sprint report · {boardName} – {productName}`. This is the page the WF-08/11 check reads (PLAN.md).

**Header.** Sprint select; then, under it, a block: sprint name `sectionTitle`; Tag "Active" or "Completed"; dates "26 Oct – 30 Oct"; "Completed on {date}" for a closed sprint; the goal in `body`, or "No goal" in `text.subtle`; for an active sprint a link "Go to Active sprints". For a sprint on a shared board (SC-07), "from {board}".

**Counting rule.** Completed work is the work **in the board's last column** when the sprint was completed (WF-11, SC-16, the Complete sprint summary). For an active sprint it is the work in the last column now. On the default board that is the same as final status (charts.md 1).

### 4.1 Summary figures

Five tiles, each drilling and naming the unit: Committed (scope at the start), Completed, Not completed, Added after the start, Removed. Under them `small`: "Completed counts work in {lastColumn} when the sprint ended." for a closed sprint, or "…at the moment" for an active one.

### 4.2 Lists

Three sections, each with a `sectionTitle` heading carrying a count, and a table. All are real tables (no separate alternative needed). 40 px rows; footer row with the total in bold.

| Section | Contents | Empty text |
|---------|----------|-----------|
| "Completed work items" ({n}) | Items in the last column at completion | "No work items were completed." |
| "Work items not completed" ({n}) | Items in the sprint that weren't | "Every work item was completed." (closed sprint) or "Nothing left to do." (active) |
| "Work items removed from sprint" ({n}) | Items taken out after the start | "No work items were removed." |

| Column | Content |
|--------|---------|
| Key | Type tile, key as link; a sub-task shows "{parent key} /" in `small` before its key |
| Summary | One line, ellipsis, tooltip |
| Priority | 16 px icon |
| Assignee | 24 px avatar or unassigned |
| Status | Read-only lozenge. For a closed sprint, the status **at completion**, and the column heading says "Status at completion" |
| {Unit} | The statistic, right-aligned. Heading is the unit |
| (note) | Tag "Added after start" when the item joined after the start (text, not only an asterisk) |

Items removed from the sprint show the Tag "Removed on {date}". Items moved to another sprint or the backlog on completion appear in "not completed" with a `small` note "Moved to {sprint or Backlog}". Completed work items that were done in an earlier sprint aren't listed here.

Completed sprints keep their membership (SC-17), so this report is stable after completion: opening it a month later gives the same numbers.

### 4.3 States

| State | Treatment |
|-------|-----------|
| Loading | Header and tile skeletons, three skeleton tables with 3 rows |
| Sprint with no work | Tiles show 0; each section shows its empty text |
| Error | Banner "Couldn't load this sprint report." with Try again |
| Large | A section with over 25 rows pages by cursor, "Load more" |

## 5. Velocity chart

**Route:** `reports/velocity`. Options: Select "Show" with "Last 5 sprints", "Last 7 sprints" (default †), "Last 10 sprints"; Refresh.

**Purpose.** The work committed and completed in each completed sprint, and the typical amount.

| Aspect | Spec |
|--------|------|
| Frame | Title "Velocity chart". Subtitle "Committed and completed {unit}, last {n} completed sprints". The board's statistic gives the unit (P-52 default is original time estimate) |
| X | One category per completed sprint, oldest left, labelled with the sprint name cut at 14 characters with an ellipsis; full name in the tooltip and table |
| Bars | Two per sprint, grouped, 2 px apart, each at most 24 px: **Committed** in `chart.todo`, **Completed** in `chart.done`. 8 px between groups. Value at the tip of **Completed** bars only; both are in the tooltip and table |
| Average | A dashed `chart.guideline` line across the plot at the average of Completed, labelled at the right "Average {n}" |
| Legend | Committed, Completed, Average |
| Tiles | "Average completed" ({n} {unit}), "Last completed sprint" (its Completed value), "Sprints shown" |

**Rules.** Committed is the scope when the sprint started. Completed is the work in the board's last column when the sprint was completed (WF-11), which is the same figure the Sprint report gives. Sprints are ordered by completion date; parallel sprints (SC-09) are listed separately by completion time. A shared sprint appears on each board that completes it, with that board's figures (P-51 †).

**Drill.** A bar opens the drill-through of its work items, with a footer link "Open sprint report" in addition to "Open in search". Tile "Average completed" doesn't drill.

**Data table.** Columns: Sprint, Dates, Committed ({unit}), Completed ({unit}), Completed on. Committed and Completed link.

| State | Treatment |
|-------|-----------|
| Empty | `ChartColumn`, "No completed sprints", "Velocity appears once a sprint has been completed." |
| One sprint | The chart shows one group; the average tile reads the same as that sprint |
| Estimates missing | Banner of charts.md 3 |

**Keyboard.** Left and Right move between sprints; Up and Down switch Committed and Completed.

## 6. Epic burndown

**Route:** `reports/epic-burndown?epic=KEY`. Options: Select "Epic" (searchable; epics of the space that have child work items, A to Z; default the last one viewed, else the epic with the most work not done); Refresh.

**Purpose.** How far an epic has come across sprints and how many sprints are left at the current pace.

| Aspect | Spec |
|--------|------|
| Frame | Title "Epic burndown: {epic name}" with the epic's key as a link. Subtitle "Done and remaining {unit} by sprint" |
| X | One category per sprint in which the epic had work, plus the active sprint, oldest left, up to the last 10; then up to 6 **forecast** sprints, labelled "Forecast 1", "Forecast 2" |
| Columns | Stacked, 2 px gap: **Done** (`chart.done`) at the bottom, **Remaining** (`chart.inProgress`) on top. Each column is the state at the end of that sprint (now for the active one). Done is cumulative, so a column's total is the epic's scope then |
| Forecast columns | **Remaining only**, drawn with a dashed 2 px `chart.guideline` outline, no fill, falling by the average work done per sprint in the last 3 completed sprints † until 0 |
| Value labels | The last real column's Remaining value at its tip, and the forecast's final column |
| Legend | Done, Remaining, Forecast |
| Tiles | "Scope" ({n} {unit}), "Done", "Remaining", "Forecast": "About {k} more sprints", or "Not enough history to forecast" when fewer than 3 sprints have completed work for this epic † |

Scope is the epic's child work items, with their sub-tasks following their parents †. Work added to the epic after a sprint appears as growth in that column's total; the tooltip lists "Added in this sprint" and "Done in this sprint" as separate rows.

Work not in any sprint (the backlog) counts in Remaining from the epic's creation.

**Drill.** A Done segment opens items done by that sprint's end; a Remaining segment opens items not done then. Forecast columns don't drill.

**Data table.** Columns: Sprint, Dates, Done ({unit}), Remaining ({unit}), Scope ({unit}), Added in sprint, Done in sprint, Note ("Forecast" or "Active sprint").

| State | Treatment |
|-------|-----------|
| No epics | `Zap`, "No epics with work items", "Create an epic and add work items to it." |
| Epic with no sprint history | One column for "Now" only, and the forecast reads "Not enough history to forecast" |
| Epic fully done | Remaining 0; forecast tile reads "All work is done" |
| Estimates missing | Banner of charts.md 3 |
| Epic deleted or not visible | The selector drops it; a stale URL picks the default silently |

## 7. Release burndown

**Route:** `reports/release-burndown?version=ID`. Options: Select "Version" (unreleased first by release date, then released newest first; default the nearest-dated unreleased version); Refresh.

**Purpose.** Whether a version will be finished by its release date.

Same plot, forecast, legend, tiles and keyboard as the epic burndown, with these changes:

| Aspect | Spec |
|--------|------|
| Scope | Work items with this version as **Fix version** (U-FLD), sub-tasks following their parent † |
| Title | "Release burndown: {version}" |
| Release date | A vertical hairline `text.subtle` at the sprint in which the date falls, labelled "Release {date}", and a row in the table. If the date is in the past or before the forecast end, the line still shows |
| Tiles | "Scope", "Done", "Remaining", "Release date" (date, or "Not set"), "Forecast" ("Finishes in {sprint name or Forecast n}") |
| Late forecast | When the forecast ends after the release date: Message banner, warning, `TriangleAlert`: "At the current pace this version finishes after its release date ({date})." Not a block |
| No release date | Information banner: "This version has no release date." with "Set the release date" for those who manage versions (`space-settings.md` section 10) |
| Released version | Banner: "This version was released on {date}." Forecast columns are left out |

**Drill, table, states:** as the epic burndown. Empty: `Package`, "No unreleased versions", "Create a version to track its progress." with a link to Versions for those allowed.

## 8. Version report

**Route:** `reports/version-report?version=ID`. Options: Version select as in section 7; Refresh.

**Purpose.** A version's scope and completion across calendar time, with the lists behind them. This is the time-based companion to the release burndown.

| Aspect | Spec |
|--------|------|
| Header | Version name `sectionTitle`; Tag Unreleased, Released or Archived; start date, release date ("Not set" when none); "{n} days left" or "Released {date}" |
| Frame | Title "Version report: {version}". Subtitle "Scope and completion in {unit}" |
| X | Calendar dates from the version's start date, else the date of its first work item, to the release date or today, whichever is later; ticks weekly |
| Lines | **Total scope**: `chart.single`, solid step. **Completed**: `chart.done`, solid step. **Forecast completion**: dashed `chart.guideline` from today to the date Completed meets scope at the average rate of the last 28 days †, drawn only for an unreleased version. A hairline marks the release date |
| Tiles | "Scope", "Completed", "Not completed", "Without {statistic}" (items with no value; drills, charts.md 3), "Forecast": a date or "Not enough history to forecast" |
| Tables | Under the chart: "Completed work items" and "Not completed work items", columns as the sprint report's (Key, Summary, Priority, Assignee, Status, {Unit}), cursor 25 rows, with totals |

Late forecast and no-release-date banners as in section 7.

**Data table.** Weekly rows: Week of, Total scope, Completed, Forecast, Note. Drill from Completed and scope cells.

| State | Treatment |
|-------|-----------|
| No versions | As section 7 |
| Version with no work items | `Tags`, "No work items in this version", "Add the version as a Fix version to work items." |
| Released with work not done | Lists as they stand; the tile "Not completed" shows the count |

**Permissions for all of this file.** Reports follow the viewer's permissions (P-14): work items in spaces or restricted data the viewer can't see are left out of lists and totals alike, so the numbers can differ from another viewer's. Versions are space-wide, so a version report shows only the items on this board's filter †; a note under the subtitle says so when the board filter hides some of the version's work: "Showing work items on {boardName} only."
