# Design foundations (DS-0)

Status: **Ready**. Requirements: BR-01 to BR-03, U-TOK, N-A11Y, N-I18N. Values live in `tokens.json`; wording lives in `copy.md`; this file holds the rules for using them.

## 1. Sources and their limits

- **Reference:** spec section 2, the spec page 4 mockup, and general knowledge of Jira Cloud and its public docs. There are no screenshots or recordings (P-01).
- **Best effort:** every token marked `"$source": "assumption"` in `tokens.json`, and all of sections 3 to 5 below. Expect correction rounds at the side-by-side review (U-SBS).
- **Spec values** are approximate by the spec's own words, and its "confirm against a live Jira screen" cannot be done (P-01).
- **Page 4 mockup:** a wireframe. It fixes structure, not styling: top bar; sidebar with Spaces expanding to boards; breadcrumb, title and tab bar; board toolbar; columns with uppercase name and count. Its grey and its card contents are placeholders, so tokens win. It also shows items now hidden by P-02 (Help, Dashboards, Plans, Timeline, Calendar, Reports, Development): follow PLAN.md section 2.4 instead.

## 2. Brand rules (BR-01 to BR-03)

- **Name:** always from the single product name setting (P-16), never typed into a component.
- **Logo:** the Integra logo at 24 px in the top bar and 48 px on sign-in, and as the favicon. Files: `client/public/integra-logo.png`, `client/public/favicon.png`. The vector or high-resolution version is an outstanding input (DECISIONS.md); at 48 px the crop may look soft.
- **Never:** Atlassian or Jira logos, product icons, illustrations or brand font; Atlassian Design System packages.
- **Empty states** use a Lucide icon on a neutral circle, not illustrations. This meets KB-03's "empty-state illustration" without any Atlassian art.

## 3. Type

System font stack only. Body is 14/20. Use the styles in `font.style` and add no others. Field labels are `label`, keys and timestamps are `small`, and board column headers are `columnHeader`.

## 4. Density and layout

Dense, like Jira. Spacing uses a 4 px base.

| Element | Measure |
|---------|---------|
| Button, text field, select | 32 px high |
| Table row, compact control | Row 40 px; control 24 px |
| Sidebar item | 32 px high |
| Top bar | 48 px |
| Page padding | 24 px left and right |
| Board column | 270 px wide, 8 px gap, 8 px inner padding, sunken surface |
| Board card | White, 8 px radius, 12 px padding, 8 px between cards |

Below 1280 px the sidebar stays manual, and boards scroll sideways. From 768 to 1023 px (tablet) the sidebar starts collapsed to icons and overlays when expanded (`screens/shell.md`), and the item view's two columns stack. Interactive targets are at least 24 px.

## 5. Icons

Lucide only, from the `lucide-react` package already in `client/package.json`. Names are the React export names and were checked against the installed version. Default stroke is 2 px; size is 16 px inline and 20 px in bars. The mapping is ours and is not meant to copy Atlassian's glyphs.

**Rules.** An icon-only control needs an `aria-label` and tooltip. Meaning never rests on colour alone: priority differs by glyph, work type by glyph, status by text.

### Work types
Shown as a 16 px tile, radius 3 px, tile colour from `color.workType`, white glyph at 12 px.

| Type | Icon | Type | Icon |
|------|------|------|------|
| Epic | `Zap` | Sub-task | `ListTree` |
| Story | `Bookmark` | Dev Task | `Code` |
| Task | `Check` | UAT-Bug | `BugPlay` |
| Bug | `Bug` | PROD-Bug | `Siren` |

### Priorities

| Priority | Icon | Priority | Icon |
|----------|------|----------|------|
| Highest | `ChevronsUp` | Low | `ChevronDown` |
| High | `ChevronUp` | Lowest | `ChevronsDown` |
| Medium | `Equal` | | |

### Shell and navigation

| Use | Icon | Use | Icon |
|-----|------|-----|------|
| Search | `Search` | Filters | `ListFilter` |
| Create | `Plus` | Spaces | `FolderKanban` |
| Notifications | `Bell` | Board (Kanban or Scrum) | `SquareKanban` |
| Settings | `Settings` | More spaces | `LayoutGrid` |
| For you | `User` | Customize sidebar | `SlidersHorizontal` |
| Recent | `Clock` | Collapse or expand sidebar | `PanelLeftClose`, `PanelLeftOpen` |
| Starred | `Star` | Expand or collapse a row | `ChevronRight`, `ChevronDown` |

### Actions and states

| Use | Icon | Use | Icon |
|-----|------|-----|------|
| More menu ("…") | `Ellipsis` | Overdue | `TriangleAlert` |
| Dropdown caret | `ChevronDown` | Last-column tick | `CircleCheck` |
| Close | `X` | Flag | `Flag` |
| Link | `Link` | Attach | `Paperclip` |
| Add child | `ListPlus` | Watchers | `Eye` |
| Share | `Share2` | Log work, time | `Clock` |
| Edit | `Pencil` | Delete | `Trash2` |
| Clone | `Copy` | Move | `MoveRight` |
| Archive | `Archive` | Print | `Printer` |
| Filter | `ListFilter` | Group | `Rows3` |
| View settings | `SlidersHorizontal` | Drag handle | `GripVertical` |
| Calendar | `Calendar` | Unassigned avatar | `UserRound` |
| Error message | `CircleX` | Warning message | `TriangleAlert` |
| Success message | `CircleCheck` | Information message | `Info` |
| Show password | `Eye` | Hide password | `EyeOff` |
| Move up | `ArrowUp` | Move down | `ArrowDown` |
| Not found, no results | `SearchX` | Permission denied | `ShieldAlert` |
| Dashboards | `LayoutDashboard` | Refresh | `RefreshCw` |
| Show data table | `Table` | Burndown | `TrendingDown` |
| Burnup | `TrendingUp` | Sprint report | `ListChecks` |
| Velocity, columns chart | `ChartColumn` | Cumulative flow, area chart | `ChartArea` |
| Control chart | `ChartScatter` | Line chart | `ChartLine` |
| Pie chart | `ChartPie` | Average age | `Timer` |
| Completed sprints | `History` | Version report | `Tags` |
| Activity feed | `Activity` | Unavailable gadget | `Lock` |

## 6. Colour use and accessibility

- **Status colour comes from category only** (WF-01, P-07). A status at QA Pass is blue, even if its column is the last one.
- **Green tick** comes from the last column alone (P-07, SC-12), never from category.
- **Focus:** 2 px ring in `color.border.focus` with 2 px offset, on all interactive elements. Never removed.
- **Reduced motion:** honour `prefers-reduced-motion`.

**Contrast, computed from the token values (WCAG relative luminance):**

| Pair | Ratio | Needs | Result |
|------|-------|-------|--------|
| White on primary | 5.20 | 4.5 | Pass |
| Primary on surface; on sunken | 5.20; 4.89 | 4.5 | Pass |
| Text primary on surface | 14.10 | 4.5 | Pass |
| Text subtle on surface; on sunken | 7.65; 7.20 | 4.5 | Pass |
| Placeholder on surface | 5.08 | 4.5 | Pass |
| Lozenge: to do | 5.73 | 4.5 | Pass |
| Lozenge: in progress | 4.94 | 4.5 | Pass |
| Lozenge: done | 5.76 | 4.5 | Pass |
| Danger on surface; on sunken; on flagged | 5.16; 4.86; 4.80 | 4.5 | Pass |
| White on danger | 5.16 | 4.5 | Pass |
| Text subtle on flagged | 7.12 | 4.5 | Pass |
| Input border on surface | 3.23 | 3.0 | Pass |
| **Spec border `#DCDFE4` on surface** | **1.34** | 3.0 for inputs | **Fails for inputs**, so inputs use `border.input` |

The spec border stays for cards, tables and dividers, which don't need 3:1 as they aren't the only cue.

## 7. Assumptions

Conventional defaults, chosen without a PO decision. Any can be changed cheaply through tokens.

| ID | Assumption |
|----|------------|
| DA-01 | Tokens the spec omits (hover, pressed, flagged yellow, shadows, sizes, layout) follow general knowledge of Jira's light theme, best effort. |
| DA-02 | Input borders use `#8590A2`, not the spec's `#DCDFE4`, as the spec value fails N-A11Y. It's the one place a token departs from a printed spec value. |
| DA-03 | Icon set is Lucide, as PLAN.md's BR-03 check names it. |
| DA-04 | Dates show as "30 Oct", as the spec's examples do, though the locale is English (US). See `copy.md`. |
| DA-05 | Custom work types use the tiles above; admins pick from a fixed icon set when creating others (spec section 5 gives each type an icon). |
| DA-06 | Space icons (SP-01 "chosen from a set") are a Lucide subset, defined in DS-3. |
