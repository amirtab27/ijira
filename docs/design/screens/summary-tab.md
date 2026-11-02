# Summary tab (DS-6)

Status: **Ready**. Requirements: U-SUM, P-02, P-07, P-14, P-20. Mockup: `docs/design/mockups/ds6.html#summary`. BE-7 contract isn't published yet.

**Best effort (P-01).** The spec lists contents only. Form choices follow the dataviz method: stat tiles for headline counts, labelled horizontal bars for breakdowns.

**Route:** `/spaces/KEY/boards/ID/summary`. **Scope: the whole space** the user can see, not the board's filter. Archived items are excluded.

## 1. Layout

Padding 24 px, width up to `layout.contentMaxWidth`. Grid of cards, 2 columns, 16 px gap; 1 column under 1024 px. Each card: `surface.default`, 1 px `border.default`, `radius.container`, padding 16 px; title in `sectionTitle`; subtitle in `small`, `text.subtle`.

| Row | Content |
|-----|---------|
| 1 | Four stat tiles, full width, in one row (2 by 2 under 1024 px) |
| 2 | Status overview; Priority breakdown |
| 3 | Work types; Workload by assignee |
| 4 | Recent activity, full width |

## 2. Stat tiles

Each: `CircleCheck`, `Pencil`, `Plus`, `Calendar` 20 px in `text.subtle`; number in `pageTitle`; label in `body`. Not links in Phase 1 (P-02: the search page arrives in Phase 2, when they link to it).

| Tile | Number | Label |
|------|--------|-------|
| Completed | Items whose status is final, resolved in the last 7 days (P-20) | "completed in the last 7 days" |
| Updated | Items updated in the last 7 days | "updated in the last 7 days" |
| Created | Items created in the last 7 days | "created in the last 7 days" |
| Due soon | Items due in the next 7 days, not in a final status (P-48) | "due in the next 7 days" |

"Last 7 days" is the 7 × 24 hours before now; "next 7 days" is today and the next 6 dates in the user's time zone †.

## 3. Breakdowns

All are horizontal bar lists, one row per value: label at left (160 px, ellipsis, tooltip), bar, then count and percentage at the tip, as "12 (24%)". Rows 28 px; bars at most 12 px thick, 4 px rounded at the data end, square at the baseline. Bars share a scale within a card. No gridlines or axis: every value is labelled. Hover or focus on a row shows a tooltip with the exact count and share. Rows are a real list (`ul`), not an image, so screen readers read each label and value.

| Card | Rows | Bar colour | Order |
|------|------|-----------|-------|
| Status overview | Each status used in the space, label as a lozenge | By category: `color.chart.todo`, `inProgress`, `done` (WF-01). The lozenge names the status, so colour isn't the only cue | Category To Do, In Progress, Done, then count |
| Priority breakdown | Each priority, with its icon | `color.chart.single` | The space's priority order |
| Work types | Each type, with its tile | `color.chart.single` | Count, high to low |
| Workload by assignee | Each person with open items (not in a final status), avatar and name; "Unassigned" last | `color.chart.single` | Count, high to low; top 10, then "Other ({n} people)" |

Status overview's subtitle: "Work items by status". A legend row under its title shows the three categories with swatches, as there are several colours. Others have no legend: one series each.

Counts in all four cover every item in the space, excluding archived ones. Workload counts open items only, which the subtitle says: "Open work items by assignee".

## 4. Recent activity

Up to 10 latest changes in the space, newest first, then "Load more". Row: 24 px avatar; sentence like a History entry with the item key as a link, such as "Priya Nair changed the status of PTB-61 to Done"; relative time. Created and commented events included; wording as `notification-panel.md` section 4, in the third person †.

## 5. States

| State | Treatment |
|-------|-----------|
| Loading | Skeleton tiles and cards at final sizes |
| Space has no items | Tiles show 0. Breakdown cards show compact Empty state "No work items yet". Activity: "No activity yet." |
| A card fails | That card shows "Couldn't load this." with Try again; others stay |
| Live | Refreshed on arrival and tab focus; no live push required |
| Tablet | One column |
