# App shell: frame, top bar, sidebar, routes (DS-2)

Status: **Ready**. Requirements: BR-01, BR-02, BR-03, NV-01, NV-02, NV-04, N-KEYS, N-A11Y, N-BROWSER, N-SEC (idle timeout). Mockup: `docs/design/mockups/ds2.html`.

**Best effort (P-01).** Structure follows the spec page 4 mockup. Measurements not printed in the spec, and everything marked †, are designer assumptions from general knowledge of Jira Cloud, not checked against a live screen. Expect correction rounds at U-SBS.

**Uses:** `tokens.json` names in `code`; components from `components.md`; wording from `copy.md` section 8.

## 1. Frame

```
+--------------------------------------------------------------+
| Top bar: 48 px, full width                                   |
+-----------+--------------------------------------------------+
| Sidebar   | Main (scrolls by itself)                         |
| 240 px    |                                                  |
| resizable |                                                  |
+-----------+--------------------------------------------------+
```

| Part | Spec |
|------|------|
| Page | CSS grid filling the viewport. `body` never scrolls vertically; sidebar and main scroll independently |
| Minimum width | 768 px (`layout.tabletMinWidth`). Below that, the page scrolls sideways; no phone layout |
| Landmarks | `header`, `nav` labelled "Main", `main` |
| Skip link | First Tab stop on every page: "Skip to main content". Visible only on focus |
| Route change | Update the tab title, then move focus to the page's `h1` (`tabindex="-1"`) |
| Tab title | `{page} – {productName}`. Each screen spec gives `{page}` |
| Overlays | Toasts, menus and panels per `components.md` and `zIndex` |

The shell does not appear on `/signin`.

## 2. What exists when (P-02)

P-02 hides anything with nothing behind it. **The element is absent from the DOM until its package lands, not disabled.** Do not ship dead controls between packages.

| Element | Appears with | Notes |
|---------|--------------|-------|
| Logo and name, profile menu with Sign out, sidebar frame, For you, Customize sidebar, collapse, resize | FE-1 | |
| Profile link in profile menu; settings gear with Users | FE-2 | Gear is for site admins only |
| Spaces section, More spaces, tab bar | FE-3 | |
| Statuses and Workflows in the settings menu | FE-4 | |
| + Create, `C` shortcut | FE-5 | |
| Bell and notification panel | FE-6 | |
| Search field, `/` shortcut | FE-8 | |
| Dashboards flyout, `/dashboards` | FE-16 (P-69) | Absent until then |
| Recent, Starred flyouts; star controls | FE-6 | Needs BE-5's recents and stars; see section 9 |
| Filters | FE-13, Phase 2 | Absent for all of Phase 1 |
| My timesheet in profile menu | FE-12, Phase 2 | Route `/timesheet`, `time-tracking.md` section 5 |

**Never built in this build (P-02):** app switcher, help, Plans, Improve or feedback. They must not exist as hidden code paths or empty routes.

## 3. Top bar (NV-01)

Height `layout.topBarHeight`. Background `surface.default`, 1 px bottom border `border.default`. Padding 12 px left and right. Vertically centred. Stays in place when main scrolls.

Left to right:

| # | Element | Measure | Behaviour |
|---|---------|---------|-----------|
| 1 | Home link: logo and name | Logo `client/public/integra-logo.png`, 24 px high by 56 px wide. Gap 8 px. Name in `sectionTitle`, `text.primary` | One link to `/for-you`. Logo `alt=""`; link `aria-label="{productName} home"`. Name comes from `GET /api/v1/settings/public` (P-16); never typed in a component |
| 2 | Search | Gap 24 px from home link. Search text field, 32 px; `flex: 1`, max 480 px, min 200 px | Placeholder "Search". Focus with `/`. Results dropdown: DS-6 |
| 3 | + Create | Gap 8 px. Primary button, 32 px, `Plus` icon plus "Create" | Opens the create dialog (DS-4). Rendered text reads "+ Create"; the plus is the icon |
| 4 | Spacer | Flexible | |
| 5 | Bell | 32 px Icon button, `Bell` 20 px; Count badge | Toggles the notification panel. See `notification-panel.md` |
| 6 | Settings | 32 px Icon button, `Settings` 20 px. Gap 4 px | **Site admins only;** for others it is absent, not disabled. Opens the settings menu |
| 7 | Profile | 32 px avatar button. Gap 4 px | Opens the profile menu |

Under 1024 px: name stays, search takes its 200 px minimum †, and + Create keeps its label.

### Settings menu (Dropdown menu)

Each item appears only once its screen exists (section 2).

| Item | Route | Screen spec | Phase |
|------|-------|-------------|-------|
| Users | `/settings/users` | DS-3 | 1 |
| Spaces | `/settings/spaces` | DS-3 | 1 |
| Statuses | `/settings/statuses` | DS-5 | 1 |
| Workflows | `/settings/workflows` | DS-5 | 1 |
| Custom fields | `/settings/custom-fields` | DS-10 (`custom-fields.md`) | 2 |
| User groups | `/settings/groups` | DS-10 (`user-groups.md`) | 2 |
| Time tracking | `/settings/time-tracking` | DS-9 | 2 |

**No product name item.** The name is changed through the API only, with no screen (P-27).

### Profile menu (Dropdown menu)

Header row, not interactive: 32 px avatar, display name in `bodyStrong`, email in `small`, `text.subtle`. Then: Profile (`/profile`, DS-3), My timesheet (`/timesheet`, Phase 2), divider, Sign out.

Sign out ends the session and goes to `/signin` with no `next` parameter and no message. If the sign-out call fails, show the failed-action toast and stay.

## 4. Sidebar (NV-02)

Background `surface.sunken`. 1 px right border `border.default`. Inner padding 8 px. Holds, in order:

| Order | Item | Icon | Kind | Goes to |
|-------|------|------|------|---------|
| 1 | For you | `User` | Link | `/for-you` |
| 2 | Recent | `Clock` | Flyout | Section 4.3 |
| 3 | Starred | `Star` | Flyout | Section 4.3 |
| 4 | Filters (Phase 2) | `ListFilter` | Flyout | Section 4.3 |
| 5 | Dashboards (Phase 3, P-69) | `LayoutDashboard` | Flyout | Section 4.3; `dashboards.md` section 1 |
| 6 | Spaces | `FolderKanban` | Section heading | Section 4.2 |
| 7 | More spaces | `LayoutGrid` | Link | `/spaces` |
| 8 | Customize sidebar, collapse | `SlidersHorizontal`, `PanelLeftClose` | Pinned footer | Section 4.4 |

Items 1 to 7 scroll together; the footer does not. 16 px gap above the Spaces heading.

### 4.1 Item row

Height 32 px, radius `radius.control`, padding 8 px, gap 8 px, `body`, `text.primary`, icon 20 px `text.subtle`.

| State | Treatment |
|-------|-----------|
| Hover | `surface.hovered` |
| Selected | `brand.selectedBg`, text and icon `brand.selectedText`, weight medium, `aria-current="page"`. Contrast 5.87:1 |
| Long text | Single line, ellipsis, full text in a tooltip |

**Selected rules.** For you is selected on `/for-you/*`. More spaces on `/spaces`. A board row on any `/spaces/KEY/boards/ID/*` route. On `/browse/KEY`, nothing is selected, but the item's space is expanded.

### 4.2 Spaces section

Heading row: 32 px, `FolderKanban` 20 px, "Spaces" in `bodyStrong`, not a link. For **site admins only** (A-03), a 24 px Icon button `Plus` at the right labelled "Create space", opening the DS-3 dialog.

**Which spaces.** Starred spaces A to Z, then up to 5 † recently visited spaces not already listed, newest first. Only spaces the user may see (P-14). Archived spaces never appear. Everything else is reached through More spaces.

**Space row.** Indent 8 px. `ChevronRight` or `ChevronDown` 16 px, space icon 20 px (`FolderKanban` until DS-3's icon set applies), name. A filled `Star` 16 px at the right if starred.

| Action | Result |
|--------|--------|
| Click chevron | Expand or collapse only |
| Click row | Go to `/spaces/KEY` (section 6) and expand |
| Hover or focus on a row, or any time on touch screens | Reveals a 24 px "More actions" Icon button replacing the star at the right |

**Space "…" menu:** "Star space" or "Remove star"; for site admins and that space's Administrators only, "Create board" (`board-admin.md`) and "Space settings" (`/spaces/KEY/settings/details`, DS-3).

**Board row.** Indent 32 px, `SquareKanban` 16 px, board name. Click goes to `/spaces/KEY/boards/ID`. The same icon serves both board types (`foundations.md`); board type isn't shown here, per the mockup.

The space holding the current route is always expanded. A user's other expanded spaces persist.

| Section state | Treatment |
|---------------|-----------|
| Loading | 3 skeleton rows at 32 px |
| Error | `small` text "Couldn't load spaces." with a Try again link; More spaces stays |
| No spaces | `small`, `text.subtle`: "No spaces yet." More spaces stays |
| Space with no boards | Row at board indent, `small`, `text.subtle`: "No boards" |

**Keyboard.** Tree nav item pattern on the Spaces tree: Up and Down move; Right expands, then enters; Left collapses, then goes to parent; Enter activates. One Tab stop for the tree; the focused row's "More actions" is the next Tab stop. Rows expose `aria-expanded` and `aria-level`.

### 4.3 Flyouts: Recent, Starred, Filters

A click, or Enter, opens a Popover to the right of the row: `layout.flyoutWidth` wide, max 480 px high, scrolling, `shadow.overlay`, `radius.container`, `zIndex.menu`. The row uses `aria-haspopup` and `aria-expanded`, and is the only thing in the sidebar that doesn't navigate on click. Uses the menu keyboard pattern; Esc closes and returns focus.

| Flyout | Content | Footer link | Empty text |
|--------|---------|-------------|------------|
| Recent | Up to 8 † recently viewed work items, newest first: type tile, key in `small`, summary. Click opens `/browse/KEY` | View all → `/for-you/recent` | Nothing viewed yet. |
| Starred | Group headings "Spaces" and "Boards", plus "Filters" in Phase 2 (SE-04). Click opens the target | View all → `/for-you/starred` | Nothing starred yet. Star a space or board to find it here. |
| Filters (Phase 2) | Starred filters. Click opens the filter's results | View all filters → `/filters` (`search.md` section 4.4) | No starred filters. |
| Dashboards (Phase 3) | "Create dashboard" row, then "Your dashboards" and "Shared with you" | View all dashboards → `/dashboards` (`dashboards.md` section 1) | No dashboards yet. Create one to see your work at a glance. |

Loading: 3 skeleton rows. Error: "Couldn't load this list." with Try again.

### 4.4 Footer, Customize, collapse, resize

**Footer.** 1 px top border `border.default`. 40 px high: the "Customize sidebar" row fills the width, with a 24 px Icon button at the far right labelled "Collapse sidebar". This is off the top bar so the logo stays top left, as BR-02 and the mockup have it †.

**Customize sidebar †.** The spec gives it no content, so it is the minimum: a Popover above the row titled "Customize sidebar", with checkboxes Recent, Starred, Filters (Phase 2) and Dashboards (Phase 3). Unticked items disappear from the sidebar; ticking restores them at their fixed place. Applies at once, no Save. For you, Spaces, More spaces and the footer aren't optional.

**Collapse.** Width becomes `layout.sidebarCollapsedWidth`. Each row becomes a centred 40 by 32 px Icon button with a tooltip to its right. Order is unchanged. Selected icon uses `brand.selectedBg`. Spaces becomes a button opening a flyout with the full Spaces tree, then More spaces is its own icon. The footer stacks: `SlidersHorizontal`, then `PanelLeftOpen`, labelled "Expand sidebar". Animate over `motion.medium`; instant under reduced motion. There is no hover-to-expand †.

**Resize.** A handle on the right edge: 1 px line, 8 px hit area, `col-resize`, turning `border.focus` on hover or drag. Clamps between `layout.sidebarMinWidth` and `layout.sidebarMaxWidth`. Double-click resets to `layout.sidebarWidth`. Hidden when collapsed. Keyboard: `role="separator"`, `aria-orientation="vertical"`, `aria-valuenow`, `-valuemin`, `-valuemax`, label "Resize sidebar"; Left and Right change it by 16 px, Home and End jump to the limits.

**Persistence (NV-02).** Width, collapsed state, expanded spaces and Customize choices are saved per user on the server, so they follow the user between browsers. They load with the session so that the sidebar doesn't jump.

**Tablet, 768 to 1023 px.** The sidebar always starts collapsed, whatever is saved. Expanding it overlays main at `layout.sidebarWidth` with `shadow.overlay` and closes on navigation, outside click or Esc. Nothing here is written back to the saved preference. At 1024 px and up the saved state applies, and the width is resizable.

## 5. Main area

Background `surface.default`. Page padding 24 px left and right. Space pages use the header in `tab-bar.md`; other pages have `h1` in `pageTitle`, 24 px from the top.

## 6. Routes (NV-04)

The three spec forms are exact. The others are designer proposals † built to sit alongside them.

| URL | View | Spec |
|-----|------|------|
| `/signin`, `/signin/new-password` | Sign-in and forced password change, no shell | `sign-in.md` |
| `/` | Redirects to `/for-you` | |
| `/for-you`, `/for-you/assigned`, `/recent`, `/starred`, `/watching` | For you | `for-you.md` |
| `/spaces` | Space directory | `space-directory.md` |
| `/spaces/KEY` | Redirects to the user's last selected board in that space, else the first by creation. With no boards, to `/spaces/KEY/summary` | `tab-bar.md` |
| **`/spaces/KEY/boards/ID`** | Board's main view: Kanban board or Active sprints (P-03) | DS-6, DS-8 |
| **`/spaces/KEY/boards/ID/backlog`** | Backlog | DS-7; KB-04 for Kanban |
| `/spaces/KEY/boards/ID/summary`, `/releases`, `/components`, `/list` | Other tabs, keeping the selected board in the URL | `tab-bar.md` |
| `/spaces/KEY/summary`, `/components`, `/list` | The same tabs for a space with no boards | `tab-bar.md` |
| **`/browse/KEY`** | Work item | DS-4 |
| `/search`, `/filters` | Search page, saved filters (Phase 2) | `search.md` |
| `/dashboards`, `/dashboards/ID` | Dashboards list and a dashboard (Phase 3) | `dashboards.md` |
| `/timesheet` | My timesheet (Phase 2) | `time-tracking.md` |
| `/spaces/KEY/settings/*`, `/settings/*`, `/profile` | Admin and profile | DS-3, DS-5, DS-9, DS-10 |

**Signed-out access.** Any route redirects to `/signin?next=<path and query>`; see `sign-in.md`.

## 7. Page-level states

Shown inside the shell, using the Empty state page variant in main. Sidebar and top bar stay usable. Wording per `copy.md` section 6 and 8.

| State | Trigger | Icon | Action |
|-------|---------|------|--------|
| App loading | Before the session and preferences return | Shell frame with skeleton rows in sidebar and main; logo and name shown | |
| Not found | API 404, or an unknown route. Same text for missing and not visible (PLAN.md 6.1) | `SearchX` | Go to For you |
| Permission denied | API 403, such as a User on `/settings/users` | `ShieldAlert` | Go to For you |
| Server error | API 5xx on a page's main load, or a render crash | `CircleX` | Try again |
| Session ended | API 401 once signed in, including the 8 h idle timeout (N-SEC) | Redirect to `/signin?next=…&reason=expired` | |

## 8. Keyboard shortcuts (N-KEYS)

The shell owns the framework. It ignores keys inside text inputs, and while an overlay is open.

| Key | Action | Owner |
|-----|--------|-------|
| `C` | Open create dialog | Shell, from FE-5 |
| `/` | Focus search | Shell, from FE-8 |
| `G` then `B` | Go to the last selected board in the current space, else the user's last selected board anywhere. With neither, go to `/spaces`. 1 s † between keys | Shell |
| `J`, `K` | Next, previous row | Lists: `for-you.md`, DS-4 onward |
| `A`, `I`, `M`, `.` | Assign, assign to me, comment, actions menu | Item contexts, DS-4. No effect where no item is in focus |

## 9. Data this screen needs from BE

Not named in `openapi.yaml` yet. FE consumes the contract; BE publishes it.

| Data | Package | Note |
|------|---------|------|
| Current user: id, name, email, avatar, site role | BE-1 | Drives gear and + Create space |
| Sidebar preferences: width, collapsed, expanded spaces, hidden items | BE-1 or BE-2 | Listed as a schema gap in PLAN.md 5.3 |
| Last selected board per space | BE-2 or BE-6 | Saved on board visit |
| Sidebar spaces: starred and recent, with boards and "can administer" | BE-2, BE-5, BE-6 | Scoped per P-14 |
| Star, unstar space and board; recently viewed items | BE-5 | |
