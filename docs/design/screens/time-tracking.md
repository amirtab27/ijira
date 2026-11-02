# Time tracking, Log work, work log tab, timesheet (DS-9)

Status: **Ready**. Phase 2. Requirements: TT-01 to TT-08, SC-20 (time tracking toggle), P-28, P-04, N-TZ, N-A11Y, N-KEYS. Mockup: `docs/design/mockups/ds9.html`. BE-13 contract isn't published yet.

**Best effort (P-01).** The requirements give behaviour and a few strings, not layout. Measurements and † items are designer assumptions from general knowledge of Jira Cloud.

## 1. Duration format (TT-01, TT-02, P-28)

| Rule | Spec |
|------|------|
| Input | Units `w`, `d`, `h`, `m`, in that order, separated by spaces: "2w 4d 6h 45m". Case-insensitive. Under the defaults of 8 hours a day and 5 days a week this is 7,125 minutes. A **bare number means hours** (P-28): "3" is 180 minutes. A decimal number is allowed with a unit, "1.5h" |
| Invalid | "Enter a duration such as 2w 4d 6h 45m." (`field.durationInvalid`). Validated on blur and submit |
| Display | The largest units that fit, zero units left out: "2w 4d 6h 45m", "1h 30m", "45m". Zero shows "0m". Never decimals. Uses the two site settings below, so changing them changes how "1d" and "1w" read and display; stored minutes don't change |
| Fields | The Duration field from `components.md` with the format hint as helper text on focus |

### 1.1 Site setting page (TT-01)

**Route:** `/settings/time-tracking`; **Time tracking** in the settings menu (`shell.md`). Site admins only; others get the permission-denied page. **Tab title:** `Time tracking · Settings – {productName}`. Frame as the other `/settings/*` pages: `pageTitle` "Time tracking", form 480 px, Save.

| Field | Spec |
|-------|------|
| Working hours per day* | Number, whole, 1 to 24, default 8 |
| Working days per week* | Number, whole, 1 to 7, default 5 |
| Example | Read-only `small` line, updating as typed: "1d = {h} hours. 1w = {d} days = {m} hours." |

Saving shows a Message banner (info) first only if any estimate or log exists: "Stored times stay the same. Only how days and weeks are read and shown changes." Footer: Primary "Save". Errors: "Enter a number from 1 to 24." and "Enter a number from 1 to 7."

## 2. Time tracking section on the work item (TT-03, TT-07)

In the work item's right column, Phase 2 replaces the Phase 1 "Original estimate" row in Details with a **Time tracking** block, placed where that row was. Heading `label` "Time tracking". Present when the work type is estimable (not Epic) and the board setting allows it (SC-20). The panel and modal opened from a board with time tracking turned off omit it; the work item's own page always shows it †.

### 2.1 Bar (TT-03)

| Part | Spec |
|------|------|
| Bar | Progress bar variant "time tracking" from `components.md`, 6 px high. From the left: **logged** in `color.progress.done`, then **remaining** in `color.progress.inProgress`, then the track. The scale is the larger of the original estimate and logged plus remaining. A 2 px `color.progress.marker` line marks the **original estimate**, 4 px taller than the bar |
| Over estimate | The part of logged time beyond the original estimate is drawn in `color.progress.over`, and the text below adds "{duration} over the original estimate" in `danger.default` with `TriangleAlert` 16 px |
| Text | Under the bar, `small`: "{duration} logged" at the left, "{duration} remaining" at the right. Below that: "Original estimate {duration}" in `text.subtle` |
| Accessibility | `role="progressbar"` with `aria-valuenow` logged minutes, `aria-valuemax` the scale, and `aria-valuetext` "{logged} logged, {remaining} remaining, original estimate {original}". Colour is never the only carrier: the text says it all |
| No estimate | Bar is the empty track. Text "No estimate" with link button "Set estimate". If time is logged: "{duration} logged" and no remaining |
| Nothing at all | Same, plus "No work logged" |
| Log work | Default button "Log work" with `Clock`, below, for Log work holders. Also in the item "…" menu |

**Edit.** Click the bar or the text opens a Popover "Edit time tracking" for Edit work items holders: two Duration fields, "Original estimate" and "Remaining estimate"; Cancel; Primary "Save". When nothing is logged yet, setting the original estimate also sets remaining to it. Once work is logged, changing the original leaves remaining alone †. Both stay editable, and the Phase 1 field in Create dialog (original only) is unchanged.

### 2.2 Roll-up (TT-07)

A work item with sub-tasks shows two bars: its own, labelled "This work item", and a second labelled "Including sub-tasks", with the sums of original, logged and remaining over the item and its sub-tasks, in the same form. Each bar's numbers stand alone; the second is never added to the first. Epics don't roll up †. The estimate badge on backlog rows and sprint cards is this same original estimate when the board's statistic is the default (`active-sprints.md` section 7.7). A work item without sub-tasks shows one bar and no label.

## 3. Log work dialog (TT-04)

**Opens from** the Log work button, the item "…" menu, a timesheet cell popover, or the work log tab's "Log work". Modal, 600 px, for holders of Log work. Title "Log work".

| Part | Spec |
|------|------|
| Note | When the item has an original estimate, first line `small`: "The original estimate for this work item was {duration}" |
| Required line | "Required fields are marked with an asterisk" |
| Time spent* | Duration field, focus on open. Helper: "e.g. 2w 4d 6h 45m". Must be above zero: "Enter a time greater than zero." |
| Date started* | Date and time picker in the user's time zone (N-TZ), default now. A future time is refused: "The start can't be in the future." †. Pre-set to the cell's day (09:00, or now for today) when opened from the timesheet |
| Remaining after this | Read-only `small` line, updating as typed: "Remaining estimate becomes {duration}." Remaining is cut by the time spent, never below zero (TT-04). Absent when the item has no remaining estimate |
| Work description | Compact rich-text editor, optional. Placeholder "Describe the work you did…" |
| Footer | Cancel; Primary "Save" (TT-04) |

Submit with Ctrl/Cmd+Enter. States: Submitting (primary loading; fields locked); Failure (error at the top, "Couldn't save the work log. Try again."; values kept); No permission (button and menu item absent; server refusal shows the shell permission message at the top). Success: close; toast "Logged {duration} on {key}." with the key as link when not already on the item; bar and tab update at once.

**Edit work log.** The same dialog, title "Edit work log", prefilled, primary "Save". The "Remaining after this" line is replaced by "Remaining estimate is adjusted by the difference." The logged total is recalculated, and remaining moves by the opposite of the change, never below zero †.

## 4. Work log tab (TT-05, TT-06)

On the work item's activity (`work-item-view.md` section 7), **Work log** joins the content tabs after History: All, Comments, History, Work log. Work log entries also appear in **All**, merged by time. The sort toggle applies.

**Entry.** 24 px avatar; first line: "{name} logged {duration} · {timeAgo}" in `bodyStrong` for the name and duration; second line `small`, `text.subtle`: "Started {date and time}" and "edited" with tooltip of when, when edited. The description below, rendered rich text. Below: "Edit" and "Delete" for the log's author, and for holders of Edit all work logs (US-07) on other people's logs. Others see neither.

| Part | Spec |
|------|------|
| Delete | Confirmation, 400 px, "Delete this work log?" and "{duration} will be removed from the time logged." Cancel; Danger "Delete". Remaining is raised by the removed time †. Toast "Work log deleted." |
| Footer | Under the list, `small`: "Total logged {duration}" |
| Empty | "No work logged yet." and, for Log work holders, a Default button "Log work" |
| Load more | Paged as other tabs |
| Live | Others' entries appear within 5 s (N-LIVE), unless the reader is mid-edit |

**History (TT-06).** Each edit or delete is recorded as a History entry: "{name} changed a work log" with the second line `{old duration} → {new duration}`, or "{name} deleted a work log" with the old duration. The "Work logged" notification (watching) is unchanged.

## 5. My timesheet (TT-08)

**Route:** `/timesheet`, `?week=YYYY-MM-DD` (the Monday). **Opens from** the profile menu, "My timesheet" (Phase 2, last in the phase). **Tab title:** `My timesheet – {productName}`. Every signed-in user sees only their own. No other user's timesheet in this build.

### 5.1 Layout

Main area, padding 24 px, width up to 1,200 px.

| Part | Spec |
|------|------|
| Title row | `pageTitle` "My timesheet"; right side, the week controls |
| Week controls | Icon buttons `ChevronLeft` "Previous week" and `ChevronRight` "Next week"; the range as a button that opens a Date picker, "26 Oct – 1 Nov 2026"; Default button "This week" when another week is shown. Weeks run Monday to Sunday †, in the user's time zone |
| Summary line | `small`: "{logged} logged this week of {capacity} capacity" using the user's weekly capacity (P-31, default 40h), and a 6 px progress bar of logged against capacity. No warning above capacity; the bar fills and the text says so |
| Grid | A table with `role="grid"` |

### 5.2 Grid

| Part | Spec |
|------|------|
| Header | Item, then seven day columns "Mon 26" to "Sun 1", then "Total". Today's column header is bold with a `brand.primary` underline. Non-working weekdays (Saturday, Sunday) have a `surface.sunken` background † |
| Item column | 280 px: type tile, key, then the summary truncated; the space key in `small`. Link opens the work item in a side panel |
| Cells | 40 px rows, 88 px wide, right-aligned duration, "2h 30m"; blank when nothing is logged |
| Row total | Sum for the item across the week, `bodyStrong` |
| Footer row | "Total": sum per day and for the week, `bodyStrong`, 1 px top border |
| Order | Items by the first day they were logged in the week, then by key |
| Items shown | Every item the user logged on in that week, plus rows added by "Add work item" |

### 5.3 Cells and quick add

| Action | Result |
|--------|--------|
| Click or Enter on an empty cell | Becomes an Inline edit duration field. Enter saves and creates a work log of that duration on that day (09:00, or the current time for today); Esc cancels. Invalid input shows the duration error under the cell. Toast not shown; the cell and totals update at once |
| Click or Enter on a cell with logs | Opens a Popover listing that item's logs for the day: duration, "Started {time}", description first line, and Edit and Delete (same rights as section 4). Button "Add work log" opens the Log work dialog preset to that item and day |
| Add work item | Last row: a Select with async search "Add work item", listing the user's recent work items first (those they can log work on). Choosing one adds an empty row; it stays only until time is logged, otherwise it is gone on reload |
| Locked cell | When the user can no longer log work on an item, its cells are read-only with the tooltip "You no longer have permission to log work on this item." |

**Keyboard.** The grid follows the ARIA grid pattern: arrows move between cells, Home and End go to the row's ends, Enter edits, Esc cancels, Tab leaves the grid. Each cell is labelled "{key}, {day and date}, {duration or no time logged}".

### 5.4 States

| State | Treatment |
|-------|-----------|
| Loading | Skeleton of the grid, 5 rows |
| Empty week | Grid headers, the "Add work item" row, and a centred line `Clock` "No work logged this week" |
| Failed save | Cell returns to its old value, toast "Couldn't save the work log. Try again." |
| Load error | Error banner with Try again; title and week controls stay |
| Live | Logs created elsewhere appear within 5 s; a cell being edited is never overwritten |
| Tablet | The grid scrolls sideways with the item column fixed; touch targets 40 px |

## 6. Copy

The strings in `progress.time*` (`copy.md` section 10) are confirmed as written: "{duration} logged", "{duration} remaining", "Original estimate {duration}", "{duration} over the original estimate". The quoted strings above are exact (`copy.md` section 9).

## 7. Components used

Progress bar (time tracking variant), Text field (duration), Date picker (date and time), Inline edit, Popover, Select with async search, Table, Modal, Menu, Message banner, Toast, Skeleton, all from `components.md`. No new tokens.
