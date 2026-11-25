# Charts: shared anatomy, accessibility and drill-through (DS-11)

Status: **Ready**. Requirements: RP-01 to RP-05, N-A11Y, N-PERF, N-TZ, P-01, P-12, P-14, P-70. Used by `reports-tab.md`, `scrum-reports.md`, `general-reports.md` and `dashboards.md` (gadgets). Mockup: `docs/design/mockups/ds11.html#burndown`.

**Best effort (P-01).** Jira's report screens were not available. Layout, measurements and † items are the designer's, from general knowledge of Jira Cloud and the dataviz method. Spec section 12 text (RP-01 to RP-05) was not at hand while writing; this spec follows PLAN.md, DECISIONS.md P-68 to P-70 and the PO's answers relayed by the PM, and any wording of the spec should be checked against it.

**Build:** charts are drawn by FE as SVG with no Atlassian packages; a charting library is FE's choice if it can meet section 6 (keyboard and table). Colours, type and spacing come only from `tokens.json`.

## 1. What "done" means in every chart (P-70, P-20)

A work item is **done** when it reaches a **final status**, dated by its **resolved time**. Leaving a final status makes it not done again from that moment (P-21). On a default board the last column holds Done, which is final, so "done" and "in the last column" agree.

**Where they disagree.** A board whose last column holds a non-final status (PLAN 2.5) shows green ticks on cards that reports do not count as done. Every report on that board shows an information Message banner at the top of the chart area: "{status} is in the last column but isn't final, so its work items aren't counted as done in reports." with a link "Configure columns" for those who can. See "Questions for the PO" in the DS-11 report; the sprint report and Complete sprint follow the last column (WF-11, SC-16), reports otherwise follow the final flag.

**Unit.** Burndown, burnup, velocity, epic burndown, release burndown and version report show the board's **estimation statistic** (SC-20) and name it everywhere a number appears. Other reports count work items. See section 3.

## 2. Frame

Every report page and every gadget uses one **chart frame**.

```
| Title (h2)                         [Show data table] [options] |
| Subtitle / unit, small                                         |
| Message banners (none, or one at a time)                       |
| Summary figures row                                            |
| Plot                                                           |
| Legend                                                         |
| Data table (collapsed until opened)                            |
```

| Part | Spec |
|------|------|
| Title | `sectionTitle`, `h2`. Names the report and its scope, as "Burndown chart: Sprint 3" |
| Subtitle | `small`, `text.subtle`. States the unit and the period: "Remaining story points · 26 Oct – 30 Oct" |
| Options | Selectors for the report (sprint, version, period, range), as 32 px Selects. 8 px gaps, wrapping |
| Show data table | Toggle button at the top right, `Table` icon, label "Show data table" or "Hide data table", `aria-expanded`, `aria-controls`. Always present, never hidden by width |
| Summary figures | A row of 3 to 5 stat tiles under the subtitle: number in `sectionTitle`, label in `small`. Each states its unit ("56 story points"). Not links unless they drill (section 5) |
| Plot | See section 4. Height `layout.chartHeight` on report pages; `layout.gadgetChartHeight` in gadgets. Never below 240 px |
| Legend | Always present for two or more series, under the plot, in `small`. A single series has no legend; the title says what it is |
| Data table | Section 6.2 |

## 3. Units (PO answer, SC-20)

| Board statistic (SC-20) | Unit label | Number format |
|-------------------------|-----------|---------------|
| Story points | "story points" (axis: "Story points") | Integer or one decimal, trailing zero dropped |
| Original time estimate | "hours" (axis: "Hours") | Hours with at most one decimal, from stored minutes. Tooltip and table add the duration form, such as "56h (1w 2d)", using the site's hours per day and days per week (TT-01) |
| Work item count | "work items" (axis: "Work items") | Integer |
| Numeric custom field {name} | The field's name, as "{name}" (axis: "{name}") | As the field |

The unit is in the subtitle, in the y-axis title, in every summary figure, in the tooltip and in the table's column heading. A board switched to another statistic redraws all charts in the new unit; nothing converts between them.

Items without a value for the statistic count as 0, and a Message banner says so when there are any: "{n} work items have no {statistic} and count as 0." with the link "Show them", a drill-through (section 5).

Reports that don't depend on the statistic (cumulative flow, control chart, created vs resolved, average age, user workload by count, pie chart) count **work items**, and say so in the subtitle.

## 4. Plot anatomy

Marks are drawn to the dataviz specification and `foundations.md`.

| Element | Spec |
|---------|------|
| Surface | `surface.default`. Plot margins: 48 px left (y labels and title), 16 px right, 16 px top, 40 px bottom (x labels) |
| Gridlines | Horizontal only, 1 px solid `border.default`, at clean steps of 4 to 6 lines. No vertical gridlines unless dates need them (burn charts, section 4.3) |
| Axis text | `small`, `text.subtle`. Y labels right-aligned beside the axis; x labels centred under ticks. Dates use `copy.md` formats ("28 Oct"). Never rotated: thin the ticks, keeping the first and last |
| Axis titles | `small` weight 600, `text.subtle`. Y title is horizontal, above the axis, left aligned |
| Zero baseline | Always shown for bars and stacked areas. Lines may start above zero only where the report says so |
| Line | 2 px, round joins and caps. The **real** series is solid; a **guideline, forecast or average** is dashed 6 px dash, 4 px gap, `chart.guideline` |
| Marker | Circle 8 px (radius 4), filled with the series colour, 2 px ring in `surface.default`. Shown at the end of a line and, on hover or focus, at the current point; not on every point unless there are 14 points or fewer |
| Bar or column | At most 24 px thick, 4 px rounded at the data end, square at the baseline, 2 px `surface.default` gap between touching bars and stacked segments |
| Area | Series colour at 10% opacity above a 2 px line; stacked areas are solid, separated by a 2 px `surface.default` gap |
| Non-working days | On a date axis for a sprint, a full-height band in `chart.nonWorking` for each non-working day (SC-21), with the label "Non-working day" in the table row. Never covers the line |
| Value labels | Selective: the line's last value, a bar's tip, a slice's share. Not a number on every point. Text uses `text.primary` or `text.subtle`, never the series colour |
| Today | A vertical hairline `text.subtle` with the label "Today" at the top, where a date range includes the present |
| Reduced motion | No draw-on animation. Under `prefers-reduced-motion` all transitions are 0 ms |

### 4.1 Series colours

Series take `color.chart.series.1` to `7` in the order the chart names them, never cycled, then `color.chart.other` for "Other". Where a series has meaning of its own it uses that token instead, which each report names:

| Meaning | Token |
|---------|-------|
| To do | `chart.todo` |
| In progress | `chart.inProgress` |
| Done | `chart.done` |
| Single series | `chart.single` |
| Guideline or forecast | `chart.guideline`, dashed |
| Scope change | `chart.scope` |

**Colour follows the entity.** A status, version, person or epic keeps its slot while it stays in the data, assigned by the entity's natural order (workflow order for statuses and columns, the space's order for priorities, A to Z for people and versions), not by size. A filter that removes entities does not repaint the rest.

**More than seven.** Show the first seven by the report's own order, and fold the rest into "Other" with `chart.other`. The data table lists every entity.

**Never colour alone.** Every series differs by at least one other channel: direct label, legend entry, dash, marker shape, position, or the table. In forced-colors mode, series use the system `CanvasText` and `Highlight` colours with dash and marker shape differences, and area bands get a 1 px outline.

### 4.2 Chart tooltip

A **chart tooltip** is a card, not the dark Tooltip component: `surface.default`, 1 px `border.default`, `radius.container`, `shadow.overlay`, padding 8 px 12 px, `zIndex.tooltip`, max width 280 px. First line `bodyStrong`: the x value ("Thu 29 Oct") or the segment name. Then one row per series: 12 px swatch (or line sample for a dashed series), name, value right-aligned, all in `small`, with the unit named once in the first line's suffix. It follows the pointer on line and area charts with a vertical crosshair (1 px `text.subtle`); on bars and slices it anchors to the mark. It shows on hover and focus, hides on Esc, and is not the only place any value appears (table).

On touch, a tap shows it and a second tap on the same mark drills in; tapping elsewhere hides it.

### 4.3 Burn chart dates

Date axes for sprints show one tick per working day, plus the non-working bands. Vertical gridlines are allowed in these charts, 1 px `border.default`, one per day up to 14 days, then one per week. Dates are shown in the user's time zone for timestamps and as plain dates for due dates (N-TZ); a sprint's start and end are timestamps.

## 5. Drill-through (RP-05)

**Every segment, bar, point, slice, band and stat tile that stands for work items opens them.** The count shown on the mark always equals the count in the list.

| Mark | Opens |
|------|-------|
| Point on a line or step line | The items that changed on that day (burn charts) or that make up the value (CFD band) |
| Bar or stacked segment | The items in that bar or segment |
| Pie slice, workload bar | The items in it |
| Control chart dot | That one item's side panel (`work-item-view.md`) |
| Stat tile and table row with a count | The items behind the count |

**Drill-through panel.** Side panel from the right, `layout.drillPanelWidth`, over the page, closes on Esc, the X or an outside click, returns focus to the mark.

| Part | Spec |
|------|------|
| Header | `h2` naming the segment as the chart does: "Completed on 28 Oct". Under it `small`: "{n} work items", or "{n} {unit}, {m} work items" when the statistic isn't the count |
| Table | 40 px rows: key with type tile, summary, status lozenge, assignee avatar, the statistic value. Sorted by key; cursor paged, 25 rows, "Load more". Keys and summaries are links to `/browse/KEY`. Back from there returns to the chart with its settings (they live in the URL, section 7) |
| Footer | "Open in search" Default button, only when the segment can be written as a query (the API says so); it opens the search page in Query mode (`search.md`). Absent otherwise |
| Empty | Not reachable: a mark with a zero count has no drill. Zero-height bars aren't focusable for drill |
| Stale | If the live list differs from the chart's count: Message banner "This list changed since the chart was drawn. {n} work items now." with "Refresh chart" |
| Error | "Couldn't load these work items." with Try again |
| Loading | 5 skeleton rows |

Permissions: lists and counts are limited to what the viewer may see (P-14), and chart totals use the same filter, so they always agree.

## 6. Accessibility (N-A11Y)

### 6.1 Chart as a keyboard control

| Aspect | Spec |
|--------|------|
| Role | The plot is one control: `role="group"`, `tabindex="0"`, `aria-roledescription="chart"`, `aria-labelledby` the title, `aria-describedby` the summary text. Marks inside are drawn with `aria-hidden` |
| Summary text | A sentence generated from the data and shown in the frame as visually hidden text and in the table caption. Example: "Burndown for Sprint 3 in story points. 120 at the start, 34 remaining after 6 of 10 working days. The guideline says 48." Includes the unit, the range, the latest or main values, and any warning |
| Arrow keys | Left and Right move the focused point along the x axis (previous or next day, bar or slice). Up and Down move between series at the same x. Home and End go to the first and last. Each move updates a live region (`aria-live="polite"`) with the same text as the tooltip, in a sentence: "29 October. Remaining 56 story points. Guideline 60." |
| Enter or Space | Opens the drill-through for the focused mark, when it has one |
| Esc | Hides the tooltip and, if the panel is open, closes it |
| Focus | The focused mark shows a 2 px `border.focus` ring with 2 px offset, plus the tooltip, so it isn't colour-only. The whole plot shows the ring when it has focus but no mark yet |
| Tab order | Options, Show data table, plot (one stop), legend entries (if they toggle), then the table. Legend entries that toggle series are buttons with `aria-pressed`; hiding a series never removes it from the table |
| Pointer | Hover targets are at least 24 px wide, larger than the mark |

A pie chart's slices are walked clockwise by Left and Right; a control chart walks dots in date order.

### 6.2 The data table alternative

Every chart has a real `table` with the same numbers as the chart, opened by **Show data table** (default closed, state in the URL as `table=1`, and remembered per user per report †). It is available to everyone, not only to screen reader users.

| Aspect | Spec |
|--------|------|
| Place | Under the legend, full width, `Table` component: 40 px rows, `label` headers, `border.default` row lines, sticky header, `max-height` 360 px with its own scroll |
| Caption | The summary sentence, visible |
| Columns | The x value first, then one column per series with the unit in the heading, then, where relevant, Added, Removed, Done, Note. A column whose values are all empty is left out |
| Rows | One per x value. Non-working days are included, with the Note "Non-working day" |
| Counts that drill | Cell values that stand for work items are links, `link` colour, labelled "{value}, show the work items" |
| Highlight | Hovering or focusing a row highlights the point on the chart, and the reverse |
| Sorting | Not sortable: the order is the chart's |
| Empty | Not applicable: a chart with no data shows the empty state instead |
| Large | Over 100 rows: paged by 100 with "Load more" |

The table is in the DOM only while open (or with the chart's `hidden` attribute while closed) so it isn't read twice.

### 6.3 Other rules

- **Contrast.** Axis and label text is `text.subtle` at 7.65:1 on white. Series colours meet 3:1 as graphics (4.9:1 and up). Gridlines are decorative.
- **Text never wears a series colour.** A swatch beside the text carries identity.
- **Status colours are reserved.** `chart.todo`, `inProgress` and `done` mean those categories only, and always carry a status name or category label.
- **Zoom and reflow.** At 200% zoom or 768 px width the plot keeps its height and scrolls sideways inside its own region rather than shrinking labels; the table remains full width.
- **Print.** The summary text, plot and table print; options and buttons don't.

## 7. State shared by all report pages

Every setting that changes the chart is in the URL query so a view can be bookmarked and shared (NV-04): `sprint`, `version`, `epic`, `range`, `period`, `by`, `table`, and the like, named in each report. Changing a setting replaces the URL, keeps focus on the control, and says "Chart updated" in a polite live region.

## 8. States for any chart

| State | Treatment |
|-------|-----------|
| Loading | The frame stays live: title, options, and skeletons at final sizes for the tiles and plot. Spinner after 200 ms. No layout shift when data arrives |
| Refreshing | Existing plot at 60% opacity with `aria-busy`, until new data arrives |
| Empty | The plot area becomes a page or compact Empty state per report (each names it), icon on a neutral circle, title, one sentence, optional action. The frame, options and the table button stay; the table shows its own "No data" row |
| Error | Error Message banner in the plot area: "Couldn't load this chart." with "Try again"; options stay. In a gadget, the same inside the gadget |
| No access | The shell's not-found page for the space (P-14). A board the viewer can't see gives the same page |
| Too much data | A chart that would show over 400 points aggregates by week, and says so in the subtitle: "Showing weekly totals." |
| Slow | Calculations that take over 3 s show "This is taking longer than usual." in `small` beside the spinner †; the target is p95 under 2 s at 100,000 items (N-PERF) |
| Stale after change | A work item changed elsewhere isn't pushed live (N-LIVE names boards and the item view). A "Refresh" Icon button, `RefreshCw`, sits beside the options; the chart refetches when the browser tab regains focus after 5 minutes † |

## 9. Components added

`components.md` section 6 holds the new components this spec uses: Chart frame, Chart tooltip, Chart legend, Stat tile and Drill-through panel.
