# For you (DS-2)

Status: **Ready**. Requirements: NV-03, NV-04, N-KEYS, A-08, P-14, P-17. Mockup: `docs/design/mockups/ds2.html#for-you`.

**Best effort (P-01).** The spec lists the contents, not the layout. Tabbed layout, columns, sort orders and † wording are designer assumptions from general knowledge of Jira Cloud.

**PO decision P-34:** Assigned to me leaves out items in a final status.

**Route:** `/for-you`, the home page, shows Assigned to me. Each tab has a URL. **Tab title:** `For you – {productName}`.

## Layout

Inside the shell's main area, content width up to `layout.contentMaxWidth`, left aligned. Padding 24 px.

| Element | Spec |
|---------|------|
| Title | `h1`, `pageTitle`: "For you" |
| Tabs | Page tabs, 16 px below title, 1 px bottom border `border.default`: Assigned to me, Recent, Starred, Watching. Links in a `nav` labelled "For you" |
| Content | 16 px below tabs |

| Tab | URL | Contents |
|-----|-----|----------|
| Assigned to me | `/for-you/assigned` (`/for-you` shows this) | Work items assigned to the user |
| Recent | `/for-you/recent` | Work items the user recently viewed |
| Starred | `/for-you/starred` | Starred spaces and boards |
| Dashboard (Phase 3, only when the user has a default dashboard, P-69) | `/for-you/dashboard` | The default dashboard in view mode (`dashboards.md` section 8). It is the first tab, and `/for-you` opens it †; without a default dashboard the tab is absent |
| Watching | `/for-you/watching` | Work items the user watches |

## Work item tables (Assigned to me, Recent, Watching)

Table component: 40 px rows, sticky header in `label`. Paged by cursor, 25 † rows; a Default button "Load more" under the table, with Loading state.

| Column | Width | Content | Shown on |
|--------|-------|---------|----------|
| Key | 112 px | Type tile 16 px; key in `small`, `text.subtle` | All |
| Summary | Rest, min 200 px | `body`, one line, ellipsis, tooltip | All |
| Space | 160 px | Space name, `small`, ellipsis | All; hidden under 1024 px |
| Status | 136 px | Read-only lozenge, colour by category only (P-07), no chevron | All |
| Priority | 48 px | Priority icon with tooltip and `aria-label` | All |
| Assignee | 48 px | 24 px avatar, or the unassigned avatar | Recent, Watching |
| Due | 88 px | Date as "30 Oct"; see below | Assigned to me |
| Viewed | 112 px | Relative time, `small` | Recent; hidden under 1024 px |
| Updated | 112 px | Relative time, `small` | Watching; hidden under 1024 px |

**Row.** Key and Summary are links to `/browse/KEY`; clicking elsewhere on the row does the same. Hover per Table. Middle-click and Ctrl/Cmd-click on the links open a new tab. Lozenges aren't editable here, so status can't change by accident.

**Overdue (A-08, P-17).** If the due date is today or earlier in the user's zone and the status isn't final: `TriangleAlert` 16 px and the date in `danger.default`, with `aria-label="Overdue, due {date}"`. No warning in a final status. No due date: an en dash, `text.subtle`. Due dates are date-only, so they don't shift across zones (N-TZ).

**Key strikethrough is not used here.** P-18 applies it to backlog rows (SC-04).

| Tab | Includes | Order |
|-----|----------|-------|
| Assigned to me | Assigned to the user, **not in a final status** (P-34) | Due date soonest first, undated last; then most recently updated |
| Recent | Viewed by the user, any status. Up to 50 † | Most recently viewed first |
| Watching | Watched by the user, any status | Most recently updated first |

All lists are limited to spaces the user may see (P-14); archived items are excluded. If the user loses access to a space, its items drop off.

**Keyboard (N-KEYS).** `J` and `K` move a highlighted row, starting from the first, and scroll it into view. Enter opens it. The row highlight has the 2 px focus ring. Tab reaches the links in order.

## Starred tab

Two groups, each with a `sectionTitle` heading, 24 px apart: "Boards", then "Spaces". A to Z. A group with nothing in it is left out. No pagination †.

Rows are 40 px, 1 px bottom border `border.default`:

| Row | Content | Link |
|-----|---------|------|
| Board | `SquareKanban` 20 px; board name; space name in `small`, `text.subtle`; star button at right | `/spaces/KEY/boards/ID` |
| Space | Space icon 20 px; space name; key in `small`, `text.subtle`; star button at right | `/spaces/KEY` |

**Star button.** 24 px Icon button, filled `Star`, `aria-pressed="true"`, labelled "Remove star". The row stays until the page reloads or the tab changes, with an outlined star, so a mistaken click can be undone with one more click. Failed: the button reverts, with a failed-action toast. It updates the sidebar immediately.

## States

Applies to each tab independently.

| State | Treatment |
|-------|-----------|
| Loading | Tabs shown. 8 skeleton rows matching the tab's columns. Keep the same layout when data arrives |
| Empty: Assigned to me | Page Empty state, `CircleCheck`. Title "Nothing assigned to you". Body "Work items assigned to you show up here." |
| Empty: Recent | `Clock`. "Nothing viewed yet". "Work items you open show up here." |
| Empty: Starred | `Star`. "Nothing starred yet". "Star a space or board to find it here." With a Default button "View spaces" to `/spaces` |
| Empty: Watching | `Eye`. "Nothing watched yet". "Watch a work item to follow its changes here." |
| Error | Error Message banner in the content area: "Couldn't load this list." with Try again. Tabs stay usable |
| Load more failed | Rows stay. The button returns, with a failed-action toast |
| Permission denied | Not applicable: every signed-in user has this page and it holds only what they may see |

**Freshness.** Fetched on arrival and on returning to the browser tab. Live updates within 5 s aren't required here (N-LIVE names board, backlog and item view).

## Data

BE-7 ("For you") provides the four lists; BE-5 provides stars, recents and watchers. Each item row needs key, type, summary, space, status name and category, whether the status is final, priority, assignee, due date, and viewed or updated time. Not yet in `openapi.yaml`.
