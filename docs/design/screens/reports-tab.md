# Reports tab and report list (DS-11)

Status: **Ready**. Requirements: RP-01, RP-02, RP-03, RP-05, SC-17, SP-05, P-03, P-68, P-70, P-14. Mockup: `docs/design/mockups/ds11.html#reports`. BE-16 contract isn't published yet.

**Best effort (P-01).** The spec text of RP-01 was not at hand; the summary view follows PLAN.md's check ("opens the report list for the board type, with counts that match a hand count"). Everything marked † is the designer's.

**PO decisions (relayed by the PM):** reports are visible to every space member who can browse; Scrum boards show the Scrum reports (RP-02) and the general reports (RP-03); Kanban boards show the general reports only (RP-03). Reports follow each board's estimation statistic where they use one. This supersedes the Reports part of P-02 (P-68).

## 1. The tab

`tab-bar.md` gets a **Reports** tab (`reports`), after the board tab and before List, as SP-05 orders them.

| Aspect | Spec |
|--------|------|
| Label | "Reports" |
| Route | `/spaces/KEY/boards/ID/reports`, and `/reports/{report}` below it |
| Board types | Scrum and Kanban (with or without the Kanban backlog) |
| Who | Every member with Browse space (P-14). Non-members get the shell's not-found page. Site admins see all spaces |
| Hidden or Customize | Can be hidden and reordered like other tabs |
| Tab title | `Reports · {spaceName} – {productName}`; a report: `{reportName} · {boardName} – {productName}` |

Data in every report is that of the **board**: the work items its saved filter selects (SP-04), plus the board's sprints, columns and statistic. A Kanban board and a Scrum board in the same space can show different numbers.

## 2. Reports home (RP-01)

**Route:** `/spaces/KEY/boards/ID/reports`. Inside the shell and tab bar (`tab-bar.md`). Content padding 24 px, width up to `layout.contentMaxWidth`.

| Part | Spec |
|------|------|
| Title | `h2` `sectionTitle`: "Reports". Under it `body`, `text.subtle`: "Charts and lists for {boardName}." |
| Refresh | Icon button `RefreshCw`, "Refresh", at the right of the title row |
| Tiles | 16 px below. A row of stat tiles, section 2.1 |
| Report groups | 24 px below the tiles; section 2.2 |

### 2.1 Summary tiles

Four tiles, 16 px gap, each a link that drills through (`charts.md` section 5). Under 1024 px they are 2 by 2.

| Board | Tile | Number | Label |
|-------|------|--------|-------|
| Both | Work items | Items on the board | "work items on this board" |
| Both | Done | Items in a final status (P-70) | "done" |
| Both | Not done | Items not in a final status | "not done" |
| Kanban | Created, 7 days | Items created in the last 7 days | "created in the last 7 days" |
| Scrum | Active sprint | The sprint name, with `small` "{n} days remaining" (SC-21 working days, as the sprint header says) | Label "active sprint". With parallel sprints (SC-09), "{n} active sprints" and the tile opens the Burndown with its selector |
| Scrum | (none) | "No active sprint" in `body` | Tile isn't a link |

Counts exclude archived items (P-43). "Done" counts items whose status is final now, whatever its resolved date; the reports' own date ranges are in each report. **The first three always add up:** done plus not done equals work items.

### 2.2 Report cards

Groups with a heading each (`sectionTitle`, 32 px above, 12 px below). Cards in a grid, minimum 280 px, up to 3 columns, 16 px gap.

| Group | Reports | Scrum | Kanban |
|-------|---------|-------|--------|
| Sprint reports | Burndown chart, Burnup chart, Sprint report, Velocity chart, Completed sprints | Yes | |
| Epics and releases | Epic burndown, Release burndown, Version report | Yes | |
| Flow and delivery | Cumulative flow diagram, Control chart, Created vs resolved, Average age | Yes | Yes |
| Work and people | Time tracking report, User workload, Pie chart | Yes | Yes |

Kanban boards show only the last two groups, with their own headings and no mention of the others (P-02).

**Card.** `surface.default`, 1 px `border.default`, `radius.container`, padding 16 px, the whole card a link. Icon 20 px in `text.subtle`; name in `bodyStrong`; description in `small`, `text.subtle`, up to 2 lines; headline figure in `body` at the bottom, 12 px above, `text.primary`. Hover `surface.hovered`; focus ring.

| Report | Icon | Description | Headline figure |
|--------|------|-------------|-----------------|
| Burndown chart | `TrendingDown` | Work left to do in a sprint, day by day | "{n} {unit} remaining", or "No active sprint" |
| Burnup chart | `TrendingUp` | Work done against total scope in a sprint | "{n} of {m} {unit} done", or "No active sprint" |
| Sprint report | `ListChecks` | What a sprint finished, and what it didn't | The active or last sprint's name |
| Velocity chart | `ChartColumn` | Work committed and completed in each sprint | "Average {n} {unit}", or "No completed sprints" |
| Completed sprints | `History` | Every sprint this board has closed | "{n} completed sprints" |
| Epic burndown | `Zap` | Progress and forecast for an epic | "{n} epics with open work" |
| Release burndown | `Package` | Progress and forecast for a version | "{n} unreleased versions" |
| Version report | `Tags` | A version's scope and completion over time | "{n} unreleased versions" |
| Cumulative flow diagram | `ChartArea` | Work items in each column over time | "{n} work items in progress" |
| Control chart | `ChartScatter` | How long work takes from start to done | "Average {n} days" or "Nothing resolved yet" |
| Created vs resolved | `ChartLine` | Work coming in against work finished | "{c} created, {r} resolved in 30 days" |
| Average age | `Timer` | How long unresolved work has been waiting | "{n} days" or "Nothing unresolved" |
| Time tracking report | `Clock` | Estimates, time spent and time remaining | "{h} logged" in duration form |
| User workload | `Users` | Open work by person | "{n} people with open work" |
| Pie chart | `ChartPie` | Split work items by a field | "By status" |

The "in progress" figure counts items whose status category is In Progress. Headline figures use the same data as their reports, so they agree with the report's summary figures.

**Order within a group is as the table gives it.** On a Kanban board "Work and people" follows "Flow and delivery".

### 2.3 Report navigation

Each report page has, under the tab bar and before its frame:

| Part | Spec |
|------|------|
| Back link | `ChevronLeft` "All reports", Subtle button, left |
| Report switch | Select "Report", 240 px, listing the reports the board's type shows, grouped as above. Choosing one goes to it, carrying no settings |
| Tab bar | Reports stays the current tab |

### 2.4 States

| State | Treatment |
|-------|-----------|
| Loading | Title live; 4 skeleton tiles; skeleton cards for the groups at final size; cards need no data to link, so they are shown at once with their headline as a skeleton line |
| Board has no work items | Tiles show 0. Cards stay, headlines read "Nothing yet" †. No Empty state replaces the page |
| Headline fails | The card stays a link; the headline shows an en dash with the tooltip "Couldn't load this figure." |
| Tiles fail | Error banner "Couldn't load these figures." with Try again; the cards stay |
| No active sprint | As the tile states. Reports needing a sprint open on the last completed sprint, or show their empty state |
| Not a Scrum board | A direct visit to a Scrum report URL on a Kanban board redirects here, with no message (as `tab-bar.md` URL rules) |
| Last column holds a non-final status | The banner of `charts.md` section 1 shows above the tiles |

## 3. Completed sprints (SC-17)

**Route:** `/spaces/KEY/boards/ID/reports/completed-sprints`. Scrum boards only. **Tab title:** `Completed sprints · {boardName} – {productName}`.

SC-17 keeps closed sprints and their membership; this is where they are listed (BACKLOG, P-68).

| Part | Spec |
|------|------|
| Title | `h2` "Completed sprints" |
| Toolbar | Search "Search sprints", 240 px (name or goal) |
| Table | 40 px rows, newest first by completed date, cursor, 25 rows, "Load more" |

| Column | Width | Content |
|--------|-------|---------|
| Sprint | Rest, min 200 px | Name as a link to its Sprint report. A shared sprint (SC-07) adds a Tag "from {board}" |
| Dates | 160 px | "26 Oct – 30 Oct" (`copy.md`); with year when not the current year |
| Goal | 240 px | Ellipsis, tooltip, en dash if none |
| Committed | 112 px | Value in the board's unit. Drills |
| Completed | 112 px | Same. Drills |
| Not completed | 112 px | Same. Drills |
| Completed on | 112 px | Date |

Heading units: "Committed ({unit})". Completed work is counted in the board's **last column at completion** for the Complete sprint summary (SC-16, WF-11), which equals the final status on the default board (charts.md section 1).

| State | Treatment |
|-------|-----------|
| Loading | 8 skeleton rows |
| Empty | `History`, "No completed sprints", "Sprints you complete are kept here." |
| No results | "No sprints match", Clear filters |
| Error | Banner "Couldn't load completed sprints." with Try again |

The table is a real table, so it needs no separate data table alternative.
