# Bell and notification panel (DS-2)

Status: **Ready**. Requirements: NT-01, NV-01, WI-07, P-05, P-14. Mockup: `docs/design/mockups/ds2.html#notifications`.

**In-app only (P-05).** No email or Teams wording or settings (Phase 4). The Notifications settings page stays hidden (P-02).

**Best effort (P-01).** NT-01 gives the bell, unread count, two tabs, and mark read one by one or all at once. Layout, the event wording, and † items are designer assumptions from general knowledge of Jira Cloud.

**PO decision P-36:** the creator and commenters watch an item automatically; the assignee doesn't. So assignment reaches the assignee through Direct, and later changes reach them only if they watch.

## 1. Bell

In the top bar per `shell.md`. 32 px Icon button, `Bell` 20 px.

| Aspect | Spec |
|--------|------|
| Badge | Count badge, at the icon's top right, overlapping the button by 4 px. `brand.primary` background, `text.inverse`, 11 px weight 700 †, 16 px high, min width 16 px, radius 8 px. Contrast 5.20:1 |
| Count | Unread across both tabs. No badge at 0. Over 99 shows "99+" |
| Label | "Notifications" at 0; "Notifications, {n} unread" otherwise. The tooltip uses the same text. `aria-expanded`, `aria-controls` |
| Open | Selected Button state while the panel is open. A second click closes |
| Updates | Count updates without a reload. BE's choice of SSE or polling; no more than 30 s † stale. Changes aren't announced by screen readers one by one |

## 2. Panel

Side panel component. Opens over the page's right edge; content underneath doesn't move.

| Aspect | Spec |
|--------|------|
| Position | Right 0, from the top bar's bottom edge to the viewport bottom. Top bar stays usable |
| Size | `layout.notificationPanelWidth`, not resizable. At 768 px it still fits, covering main |
| Surface | `surface.default`, 1 px left border `border.default`, `shadow.overlay`, `zIndex.panel` |
| Open, close | Slides over `motion.medium`; none under reduced motion. Closes on Esc, outside click, the X, the bell, or following a row |
| Role | `role="dialog"`, `aria-label="Notifications"`, not modal. Focus moves to the selected tab on open; returns to the bell on close. Page shortcuts are off while it's open |

**Inside, top to bottom:**

| Part | Spec |
|------|------|
| Header | 48 px, padding 16 px. "Notifications" in `sectionTitle`, as `h2`. Right: 32 px Icon button `X`, "Close" |
| Tab row | Padding 16 px left and right, 1 px bottom border. Content tabs: "Direct" and "Watching", each with its unread count in a neutral Count badge (`surface.pressed`, `text.primary`), none at 0. Right end: Subtle compact button "Mark all as read" |
| List | Scrolls by itself; takes the rest of the height |

**Tabs** use the tab pattern: arrows and Home, End. They always open on Direct †. They have no URL, as the panel is an overlay.

**"Mark all as read"** covers **both tabs**, so that the bell goes to zero (NT-01 "all at once"). It's hidden when nothing is unread. It updates at once; on failure, the old state returns, with the failed-action toast.

## 3. Row

Newest first. Padding 12 px 16 px; 1 px bottom border `border.default`; height follows content. Whole row is a link to `/browse/KEY`, with the comment anchor if there is one (DS-4).

```
[avatar 32]  {sentence, body}                         [unread dot]
             [type tile] PTB-61 · Summary, one line, small
             Comment excerpt, two lines max, small (comment or mention only)
             5 minutes ago, small, text.subtle
```

| Part | Spec |
|------|------|
| Avatar | Actor, 32 px; deactivated form when applicable |
| Sentence | Per section 4. Actor's name in `bodyStrong` |
| Item line | Type tile 16 px, key, then summary, `small`, one line, ellipsis |
| Excerpt | Plain text from the comment, mentions as "@name", 2 lines then ellipsis. No images or formatting |
| Time | Relative per `copy.md`; full date and time in a tooltip |
| Unread | Row background `brand.selectedBg`, **plus** a 24 px Icon button at the top right with an 8 px `brand.primary` dot, labelled "Mark as read". So unread isn't shown by colour alone. Screen-reader text "Unread" begins the row |
| Read | `surface.default`; no button. There is no "mark as unread" † (not in NT-01) |
| Hover | `surface.hovered`, or `brand.selectedBg` stays when unread |

**Click a row:** marks it read, closes the panel, goes to the item. **Click the dot:** marks it read and stays, leaving the row in place and moving focus to the next row's control, or to the tab if none remain. Unread counts in the bell and tabs drop at once; on failure, the state reverts, with a toast.

**Live arrival.** New notifications update the counts at once. While the panel is open, they appear at the top only if the list is scrolled to the top; otherwise a compact button "New notifications" appears there and scrolls up †. This keeps a row from moving under the pointer.

**Pagination.** Cursor, 20 † rows, fetching the next page near the bottom, and a "Load more" button as the keyboard route.

## 4. Events and wording

**Direct holds events aimed at this user. Watching holds changes to items they watch.** Rules:
- **Nobody gets a notification for their own action.**
- **No duplicates across tabs.** An event that's Direct for a user doesn't also appear in Watching, even on a watched item.
- **No visibility leak (P-14).** A user no longer able to see the item doesn't get the row at all, and the count excludes it.
- **Status names are data,** shown as stored. Seed values are To Do, In Progress and Done (P-22).

| Tab | Event | Sentence | Excerpt | Phase |
|-----|-------|----------|---------|-------|
| Direct | Mentioned, in a comment or description | {actor} mentioned you in {key} | Yes, for a comment; for a description mention, the excerpt line is left out | 1 |
| Direct | Assigned to the user | {actor} assigned {key} to you | | 1 |
| Watching | Commented | {actor} commented on {key} | Yes | 1 |
| Watching | Transitioned | {actor} changed the status of {key} to {status} | | 1 |
| Watching | Assignee changed, to someone else | {actor} assigned {key} to {assignee} | | 1 |
| Watching | Assignee removed | {actor} unassigned {key} | | 1 |
| Watching | Other field updated | {actor} updated {field} on {key} | | 1 |
| Watching | Work logged | {actor} logged {duration} on {key} | | 2 |

The event list is drawn from NT-02's, which is the only list in the spec. Resolved is left out as it would duplicate Transitioned. Created is left out, as nobody watches an item before it exists. `{key}` in the sentence is plain text: the whole row is the link.

## 5. States

Each tab has its own.

| State | Treatment |
|-------|-----------|
| Loading | 5 skeleton rows at typical height |
| Empty, Direct | Compact Empty state, `Bell`. "No notifications". "Mentions and work assigned to you show up here." |
| Empty, Watching | `Eye`. "No notifications". "Changes to work items you watch show up here." |
| Error | Compact error text in the list area: "Couldn't load notifications." with Try again. Header stays usable. Bell keeps its last count |
| Count fails to load | No badge. Doesn't show an error on the bell; the panel states it if opened |
| Load more failed | Rows stay, with the button and a failed-action toast |
| Item since deleted | Row stays readable for context; following it reaches the shell's not-found page. BE may instead remove it |
| Permission denied | Not applicable: every signed-in user has their own |

## 6. Data

From BE-5, not yet in `openapi.yaml`: notifications list per tab with cursor; unread counts per tab; mark one read; mark all read; a way to learn of new ones. A row needs actor, event type, item key, type and summary, field or status or assignee values, excerpt, time, read state. BE-5 owns creating them.
