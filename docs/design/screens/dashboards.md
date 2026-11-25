# Dashboards and gadgets (DS-11, RP-04)

Status: **Ready**. Requirements: RP-04, RP-05, NV-02, NV-03, P-69, P-14, P-34, P-70, N-A11Y. Mockup: `docs/design/mockups/ds11.html#dashboard`, `#picker`, `#shared`. BE-17 contract isn't published yet.

**Best effort (P-01).** The spec text of RP-04 was not at hand; this follows PLAN.md's check ("a user creates a personal dashboard, adds, moves and removes gadgets, shares it with a group or a space, and sees Dashboards in the sidebar") and the PO's answers relayed by the PM. Wording and measures marked † are the designer's.

**PO decisions (relayed):**
- Dashboards are personal and built from gadgets (P-69). A user can have several.
- Sharing is with a **group or a space** and is **view-only**.
- The owner can mark one dashboard as the default, and it shows on For you.
- The first gadgets are Filter results, Assigned to me, Sprint burndown, Created vs resolved, Pie chart and Recent activity.
- Dashboards returns to the sidebar. Plans stays absent (P-02). The team dashboard (D-05) stays out.

**Reuse.** Gadgets that draw charts use `charts.md` (marks, colours, units, tooltip, keyboard, data table, drill-through) at gadget size. Tables use the Table component, avatars the Avatar component, and layout and spacing only `tokens.json`.

## 1. Sidebar entry

`shell.md` gets a **Dashboards** row after Filters, with `LayoutDashboard`. It exists only once FE-16 lands (P-02). A Flyout, like Recent and Starred (`shell.md` 4.3):

| Part | Spec |
|------|------|
| Top row | "Create dashboard" with `Plus`, a link-style row that opens the Create dialog (section 4.1) |
| "Your dashboards" | Up to 8, the default first, then by last viewed. Row: name; Tag "Default" on the default |
| "Shared with you" | Up to 5, by last viewed, with the owner's name in `small` |
| Footer | "View all dashboards" → `/dashboards` |
| Empty | "No dashboards yet. Create one to see your work at a glance." |
| Loading, error | 3 skeleton rows; "Couldn't load this list." with Try again |

Selected state: the row is selected on `/dashboards` and `/dashboards/ID`. **Customize sidebar** gets a Checkbox "Dashboards".

## 2. Dashboards page

**Route:** `/dashboards`. **Tab title:** `Dashboards – {productName}`.

| Part | Spec |
|------|------|
| Title | `h1` "Dashboards"; right: Primary "Create dashboard" |
| Tabs | Page tabs in the URL (`?tab=`): "My dashboards" (default), "Shared with me" |
| Toolbar | Search field "Search dashboards", 240 px, by name, 300 ms after typing |
| Table | 40 px rows, A to Z, cursor 25, "Load more" |

| Column | Width | Content |
|--------|-------|---------|
| Name | Rest, min 240 px | `LayoutDashboard` 20 px, name as link to `/dashboards/ID`, Tag "Default" (My dashboards only) |
| Owner | 200 px | Avatar and name. Hidden in My dashboards |
| Shared with | 200 px | "Private", "Space: {name}" or "Group: {name}" |
| Gadgets | 96 px | Count |
| Updated | 120 px | Relative time |
| (actions) | 48 px | "…" |

**"…" menu.** My dashboards: Open; Edit details; Share; Set as default or Remove as default; Delete (danger). Shared with me: Open; Copy dashboard (†, see questions in the DS-11 report). Items needing a permission the user lacks are absent.

| State | Treatment |
|-------|-----------|
| Loading | 8 skeleton rows |
| Empty, My dashboards | `LayoutDashboard`, "No dashboards yet", "Create a dashboard to see your work at a glance." with "Create dashboard" |
| Empty, Shared with me | "Nothing has been shared with you" |
| No results | "No dashboards match", Clear filters |
| Error | "Couldn't load dashboards." with Try again |

## 3. Dashboard page

**Route:** `/dashboards/ID`. **Tab title:** `{dashboardName} – {productName}`. Padding 24 px, full width of main (no max width).

**Header.** Breadcrumb "Dashboards / {name}". Title row: `h1` name (one line, ellipsis); Tag "Default" if so; right: the actions below. Under it, `small` description if any.

### 3.1 Owner, view mode

| Control | Spec |
|---------|------|
| Add gadget | Primary button, opens the picker (section 5) |
| Edit layout | Default button, `Rows3`; starts edit mode (section 6) |
| Share | Default button, `Share2`; opens the Share dialog (section 7). Shows the current state in its tooltip: "Shared with {name}" or "Private" |
| "…" | Icon button "More actions": Edit details, Set as default or Remove as default, Refresh all, Delete |

### 3.2 Shared with me (view-only state, PO answer)

A viewer who isn't the owner sees **no edit controls anywhere**: no Add gadget, Edit layout, Share, Set as default, Delete, drag handles, gadget Configure or Remove, and no empty-state action.

| Part | Spec |
|------|------|
| Title row | Name, a Tag "Shared" and, right, a Default button "Copy dashboard" (†) and "…" with Refresh all |
| Info line | Directly under the title: `Info` 16 px and `small` text, `text.subtle`: "{owner name} shared this dashboard with {Group: name or Space: name}. You can view it but not change it. Work items shown follow your own permissions." Not dismissible; it is the only explanation of the limited controls |
| Gadgets | Header shows the title, Refresh and a "…" holding only Refresh, and View data table for charts. No Configure |
| Gadget content | Uses the **viewer's** permissions and identity: Assigned to me shows the viewer's own items; filters and boards the viewer can't see show the unavailable state (section 8) |
| Layout | As the owner set it; the viewer can't reorder |
| Keyboard | Gadgets aren't draggable, so there are no lift controls; Tab reaches gadget links and buttons in reading order |

If the viewer loses access (unshared, left the space or group, dashboard deleted), the next request shows the shell's not-found page, and the entry leaves the sidebar and list silently.

### 3.3 Grid

A dashboard has one **layout**, a count and proportion of columns:

| Layout | Columns | Widths |
|--------|---------|--------|
| One column | 1 | 100% |
| Two columns | 2 | 1 : 1 (default) |
| Two columns, wide left | 2 | 2 : 1 |
| Two columns, wide right | 2 | 1 : 2 |
| Three columns | 3 | 1 : 1 : 1 |

Gutters 16 px. Gadgets stack in their column with 16 px between, in saved order. Under 1024 px the grid is one column, in reading order (column 1 top to bottom, then column 2, then column 3). At 768 px nothing is hidden or cut.

### 3.4 Gadget (shared anatomy)

A card: `surface.default`, 1 px `border.default`, `radius.container`. Min height 160 px.

| Part | Spec |
|------|------|
| Header | 40 px, padding 0 12 px, 1 px bottom border. Title `h2` in `bodyStrong`, one line, ellipsis, tooltip (the owner's custom title, else the gadget's name). At the right, Icon buttons 24 px: "Refresh" (`RefreshCw`), "More actions" (`Ellipsis`) |
| Subtitle | Optional `small` `text.subtle` line under the header text, such as "Assigned to you" |
| Body | Padding 12 px. A list, a chart or a feed |
| Footer | Optional, `small`, link in `text.link`, padding 8 px 12 px: "Open in search", "View all", "Open full report" |
| Menu | Configure (owner), Refresh, View data table (chart gadgets: opens a 600 px Modal with the chart's data table), Remove (owner) |

**Remove** (owner): Modal 400 px, "Remove {title}?", "It's removed from this dashboard. You can add it again from the picker.", Cancel and Danger "Remove". Toast "{title} removed".

**Refresh** fetches that gadget only; a spinner replaces the icon, and the body keeps its content at 60% opacity. The page also refetches all gadgets when the browser tab regains focus after 5 minutes †, and "Refresh all" does it on demand. There is no live push (N-LIVE).

**Gadget heading levels.** The page `h1` is the dashboard name; each gadget is a `section` labelled by its `h2`.

**States per gadget:** loading, empty, error, unavailable, as section 8. One gadget's failure never affects another.

## 4. Dialogs

### 4.1 Create dashboard

Modal 400 px, title "Create dashboard".

| Field | Control | Rule |
|-------|---------|------|
| Name* | Text | 1 to 80 †; unique among the user's own dashboards: "You already have a dashboard with this name." |
| Description | Multi-line, 2 rows | Optional, up to 300 † |
| Layout | Select | The five layouts, default Two columns |

Footer: Cancel, Primary "Create dashboard". On success: go to the new dashboard, which is empty (section 8), and focus "Add gadget". Failure: error at the top, values kept. The first dashboard a user creates is **not** made the default automatically (†; the owner chooses).

### 4.2 Edit details

Same dialog, title "Edit dashboard", Name and Description only, Save.

### 4.3 Delete

Modal 400 px. "Delete {name}?" "Its gadgets are removed and anyone it's shared with loses access. This can't be undone." If the dashboard is the default, add "It's also removed from For you." Buttons: Cancel, Danger "Delete". After: go to `/dashboards`; toast "{name} deleted".

## 5. Gadget picker

**Opens from** "Add gadget" (owner only). Modal 800 px, 90% height, title "Add a gadget".

| Part | Spec |
|------|------|
| Left, 200 px | Search field "Search gadgets", then a Radio group of categories: "All", "Work items", "Charts", "Activity" |
| Right | Grid of gadget cards, 2 columns, 16 px gap |

**Gadget card.** 1 px `border.default`, `radius.container`, padding 12 px. Icon 20 px; name `bodyStrong`; description `small`; Primary compact "Add" button at the bottom right. Focus ring on the card's button. Hover `surface.hovered`.

| Gadget | Category | Icon | Description |
|--------|----------|------|-------------|
| Filter results | Work items | `ListFilter` | A list of work items from a saved filter. |
| Assigned to me | Work items | `User` | Open work items assigned to you. |
| Sprint burndown | Charts | `TrendingDown` | Work left in a sprint, day by day. |
| Created vs resolved | Charts | `ChartLine` | Work coming in against work finished. |
| Pie chart | Charts | `ChartPie` | Work items split by a field. |
| Recent activity | Activity | `Activity` | The latest changes in your spaces. |

The list comes from the API's gadget catalogue (BE-17); FE shows only the gadgets it returns, and no placeholder for later ones (P-02). The same gadget can be added more than once.

**Adding.**
1. "Add" closes the picker and places the gadget at the **top of the column with the fewest gadgets** (first column on a tie) †.
2. A gadget with required settings (Filter results, Sprint burndown, Created vs resolved, Pie chart) opens its **Configure dialog** (section 5.1) at once. **Cancel there removes the new gadget.** A gadget without any (Assigned to me, Recent activity) is added with defaults.
3. The page scrolls the gadget into view, focuses its title, and a live region says "{name} added."

| State | Treatment |
|-------|-----------|
| No match | "No gadgets match", Clear search |
| Loading | 6 skeleton cards |
| Error | "Couldn't load gadgets." with Try again |
| Add fails | Message at the top of the picker; it stays open |

### 5.1 Configure dialog

Modal 600 px, title "Configure {gadget name}". The first field of every gadget is **Title**, text, optional, placeholder the default name, up to 60 †. Footer Cancel, Save (Primary "Add gadget" for a new one). Save applies, closes, refreshes that gadget. Fields marked * are required: "Choose a {thing}".

## 6. Gadgets

Each is its own card. Charts use `layout.gadgetChartHeight`.

### 6.1 Filter results

| Setting | Control |
|---------|---------|
| Filter* | Select with search of the saved filters the user can see (SE-04): name, with the owner in `small` |
| Columns | Multi-select: Status, Assignee, Priority, Work type, Due date, Updated. Key and Summary always show. Default Status, Assignee, Priority |
| Rows | Select 5, 10, 15, 20 (default 10) |

Body: a table with 32 px rows, key (type tile, key), summary, and the chosen columns, ordered by the filter's own ORDER BY. A status is a read-only lozenge. Footer: "Showing {n} of {m}" in `text.subtle` and the link "Open in search" (Query mode, `search.md`). Subtitle: the filter's name. The viewer sees results by **their** permissions (P-14), which can be fewer than the owner's.

Empty: `ListFilter`, "No work items match this filter."

### 6.2 Assigned to me

Setting: Rows (5, 10, 15, 20; default 10). Subtitle "Assigned to you". Body: the For you table (`for-you.md`): key, summary, status, priority, due date with the overdue rule (A-08, P-17), ordered as For you, **leaving out final-status items (P-34)**. It always shows the **viewer's** items, so a shared dashboard shows each viewer their own. Footer link "View all" → `/for-you/assigned`. Empty: `CircleCheck`, "Nothing assigned to you".

### 6.3 Sprint burndown

| Setting | Control |
|---------|---------|
| Board* | Select with search of Scrum boards the user can browse, grouped by space |
| Sprint | Radio group: "Active sprint" (default, follows the board) or "A specific sprint" with a Select of that board's active and completed sprints |

Body: a compact burndown (`scrum-reports.md` 2): remaining step line and dashed guideline, non-working bands and scope-change markers without labels; axes with 3 y ticks and first, middle and last x tick. Above it, `small`: "{n} {unit} remaining · {k} days left", the unit being the board's statistic (SC-20). Footer link "Open burndown chart". Subtitle: "{sprint name}". Keyboard, tooltip and table as `charts.md`.

Empty: with "Active sprint" and none active: `TrendingDown`, "No active sprint", "This gadget follows the active sprint of {board}." (the board name is shown only if the viewer can browse it). Sprint with no work: "Nothing to burn down".

### 6.4 Created vs resolved

| Setting | Control |
|---------|---------|
| Source* | Radio group "Board" or "Saved filter", each with its Select |
| Period | Select: Last 7, 14, 30 (default), 90 days |
| Group by | Select: Daily, Weekly, Monthly (default Daily; Weekly beyond 30 days) |
| Show cumulative totals | Checkbox |

Body: the compact chart of `general-reports.md` 3, orange Created and green Resolved with different marker shapes, a legend, and `small` "{c} created · {r} resolved". Resolved means a final status (P-70). Footer "Open full report" when the source is a board. With a filter source there is no full report, so the footer reads "Open in search".

Empty: `ChartLine`, "No activity in this period".

### 6.5 Pie chart

| Setting | Control |
|---------|---------|
| Source* | Radio group "Board" or "Saved filter" with its Select |
| Group by* | Select: Status, Assignee, Priority, Work type, Reporter, Resolution, Component, Fix version, Labels, Epic (default Status) |
| Include done work items | Checkbox, default on |

Body: a donut up to 160 px with the total in the centre and, to the right (below under 480 px), the list of up to 7 groups with swatch, name, count and share, plus "Other"; no outside labels in a gadget. Slices and list entries drill to their items (`charts.md` 5). Footer "Open full report" for a board source. Empty: `ChartPie`, "No work items to show".

### 6.6 Recent activity

| Setting | Control |
|---------|---------|
| Spaces | Multi-select of the user's spaces; empty means all (default "All my spaces") |
| Rows | Select 5, 10, 15, 20 (default 10) |

Body: a feed as the Summary tab's recent activity (`summary-tab.md`): 24 px avatar, the sentence ("Priya Nair changed the status of PTB-61 to Done"), the key as a link, relative time. Limited to spaces the viewer can browse. Subtitle "{n} spaces" or "All your spaces". Footer none. Empty: `Activity`, "No recent activity".

## 7. Share dialog

**Opens from** Share (owner only). Modal 600 px, title "Share {name}".

A Radio group, one choice (the model SE-04 uses for filters, without "Everyone"; the PO named only a group or a space):

| Choice | Label | Control |
|--------|-------|---------|
| Private (default) | "Private" with `small` "Only you" | |
| Space | "Space" with `small` "Members of the space" | Select of the spaces the user belongs to |
| Group | "Group" with `small` "Members of the group" | Select of user groups (U-GRP) |

A Message banner, information: "People you share with can view this dashboard but not change it. They see work items by their own permissions." Footer: Cancel, Primary "Save". The Select is required for Space and Group: "Choose a space" and "Choose a group".

**Effects.**
- Members of the chosen space or group see it under "Shared with me" and in the sidebar; no notification (NT-02 is Phase 4).
- A viewer's data follows their permissions. A gadget whose filter or board the viewer can't see shows the unavailable state to them.
- Changing back to Private removes access at once; viewers get not-found on their next request.
- Deleting a group makes dashboards shared with it private to their owners, as for filters (P-58) †.

| State | Treatment |
|-------|-----------|
| Saving | Primary loading |
| Failure | Error at the top, choice kept |
| No groups, no spaces | The disabled option reads "You aren't a member of any spaces" or "No groups exist yet" under its label |

## 8. Default dashboard and For you

**Set as default** is in the dashboard's "…", the list's "…" and nowhere else. It applies to the owner's **own** dashboards only. One at a time: choosing another moves the Tag "Default" and shows toast "{name} is now your default dashboard". **Remove as default** clears it. Deleting the default clears it.

**On For you** (`for-you.md`): when the user has a default dashboard, For you gets an extra first tab **Dashboard**, and `/for-you` opens it (†, see questions in the DS-11 report). Route `/for-you/dashboard`. Without a default, the tab is absent and `/for-you` shows Assigned to me as before.

| Part | Spec |
|------|------|
| Row above the grid | The dashboard's name in `sectionTitle`; right: "Open dashboard" link to `/dashboards/ID` |
| Grid | The dashboard in view mode, with its gadgets and layout. **No edit controls here**, even for the owner; editing is on the dashboard's own page |
| Empty | "This dashboard has no gadgets yet." with, for the owner, a Default button "Add gadgets" linking to the dashboard page |
| Error | "Couldn't load your dashboard." with Try again; the other For you tabs stay usable |

## 9. Layout editing

**Edit layout** (owner, `Rows3`) switches the page to edit mode.

| Part | Spec |
|------|------|
| Header | Replaces the action buttons with: Select "Layout" (five options, with their proportions in the labels, "Two columns, wide left"), Default "Cancel", Primary "Save layout". The info line reads "Drag gadgets, or use their menus, to rearrange them." |
| Gadgets | Content is inert, 60% opacity (no tooltips, no drilling). A 1 px dashed `border.focus` outline. In the header: `GripVertical` handle at the left, the title, and at the right Icon buttons "Move up" (`ArrowUp`), "Move down" (`ArrowDown`) and "More actions" holding "Move to column {n}" for each other column and "Remove" |
| Columns | An empty column shows a dashed `border.default` drop area with "Drop a gadget here" |

**Drag and drop** uses the shared behaviour (`components.md` 3): a lifted gadget leaves a same-height placeholder; the column under the pointer shows `brand.selectedBg`; it commits on drop. **Keyboard path:** Space on a gadget's handle lifts it; Up and Down move it within its column, Left and Right to the neighbouring column; Space drops, Esc cancels. A live region says "{title} moved to column {n}, position {m} of {total}". The Move buttons and menu give the same result without dragging.

**Changing the layout.** To fewer columns: gadgets in removed columns go to the end of the last column in their order; nothing is lost. To more columns: existing gadgets stay put.

**Save and cancel.** Changes apply together on Save. Cancel with changes confirms: "Discard changes?" (`copy.md`). Saving shows Primary loading; failure keeps edit mode with the error banner "Couldn't save the layout. Try again." If the dashboard changed elsewhere since it was opened: "This dashboard changed elsewhere. Reload to see the latest." with Reload.

Adding, configuring and removing gadgets save at once (they are separate dialogs), also in edit mode.

## 10. States

| State | Treatment |
|-------|-----------|
| Loading, page | Title and action skeletons; skeleton gadget cards in the saved layout, 200 px tall |
| Loading, gadget | Skeleton body at the gadget's final height; spinner in the header after 200 ms |
| Empty dashboard, owner | `LayoutDashboard`, "This dashboard is empty", "Add gadgets to see your work at a glance." with Primary "Add gadget" |
| Empty dashboard, viewer | "This dashboard is empty", "{owner} hasn't added any gadgets yet." |
| Gadget error | Inside the gadget: Message banner "Couldn't load this gadget." with Try again; the header stays |
| Gadget unavailable | Source was deleted or isn't visible to the viewer: `Lock` icon, "This gadget's {filter or board} isn't available." plus, for the owner, a Default button "Configure". The same text for deleted and not visible, so nothing leaks (P-14) |
| Not found, no access | The shell's not-found page, "This dashboard doesn't exist, or you don't have access to it." |
| Server error | The shell's server error page |
| Over limit | A dashboard holds up to 20 gadgets †; "Add gadget" then reads disabled with the tooltip "A dashboard can hold 20 gadgets." |

## 11. Accessibility and keyboard

- Each gadget is a `section` with an `h2`; tab order follows reading order.
- Every Icon button has an `aria-label` and tooltip. Menus follow the Dropdown menu pattern.
- Charts in gadgets are the same keyboard control as in reports (`charts.md` 6.1), and "View data table" in the gadget menu opens the same table in a Modal.
- Edit mode announces every move and every mode change ("Editing layout", "Layout saved") through a polite live region.
- Dialogs follow the Modal rules: focus in, trapped, returned to the control that opened them.
- Nothing relies on colour alone: the Default and Shared states are Tags with text; unavailable gadgets carry an icon and text.
- Reduced motion: gadgets do not animate on drag settle or insertion.

## 12. Data

BE-17 provides, not yet in `openapi.yaml`: dashboards (list own and shared, create, edit details, delete, default flag); gadgets (catalogue, add, configure, remove); layout (type and each gadget's column and position); sharing (private, space, group); gadget data endpoints that reuse BE-16 report data and the search API, all filtered by the **viewer's** permissions; and the viewer's own identity for Assigned to me. Sharing is enforced on the server: non-members get 404 (P-14).
