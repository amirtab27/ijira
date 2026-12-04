# Copy conventions and shared labels (DS-0)

Status: **Ready** for the conventions and shared labels here. Each screen's own labels are added in its DS package. FE moves these strings into `client/src/i18n/en-US.json` (N-I18N); no component holds a hard-coded string.

**Best effort (P-01).** Spec wording is exact. Wording marked † is the designer's, based on general knowledge of Jira, and has not been checked against a live screen.

## 1. Voice and format

| Rule | Example |
|------|---------|
| Sentence case for buttons, labels, titles, menus | "Create sprint", "Log work" |
| Uppercase only through styling, in column headers and lozenges; store normal case | Stored "In Progress", shown IN PROGRESS |
| Plain and short; say what happened and what to do next | "This file is over 10 MB. Choose a smaller file." † |
| Don't blame, and don't say "please" or "sorry" | |
| No trailing period on labels or buttons; full sentences in messages | |
| "…" for menus marked in the spec and for placeholders | "Add…" |

## 2. Vocabulary

The UI matches Jira Cloud's current terms, as the spec does. JIP's everyday words are not UI words.

| Use | Not | Note |
|-----|-----|------|
| work item | ticket, issue | JIP says "ticket"; the spec says "work item" |
| space | project | The IQL field accepts both `project` and `space` (SE-03) |
| Active sprints | sprint board | Tab name |
| Kanban board | | Tab name |
| work type | issue type | |
| Sub-task | subtask, sub task | SC-10's Group option prints "Subtask"; use "Sub-task" throughout unless the reviewer objects † |
| Log work, work log | timesheet entry | "My timesheet" is only the TT-08 page |
| Flag | impediment | |

Status names and work type names are data, and are shown as stored.

## 3. Product name and tab title

- `{productName}` everywhere; default "iJIRA" (P-16).
- Tab title: `{page} – {productName}`, with an en dash (BR-01).

## 4. Dates, times, numbers

| Item | Format | Source |
|------|--------|--------|
| Date, short | 30 Oct | Spec examples |
| Date range | 26 Oct – 30 Oct | SC-02 |
| Date with year, when not the current year † | 30 Oct 2025 | |
| Date and time † | 30 Oct 2026, 2:45 PM | |
| Relative time † | 5 minutes ago, yesterday; absolute after 7 days | TT-05 "<time ago>" |
| Duration | 2w 4d 6h 45m | TT-02 |
| Count | 87 work items; 1 work item | SC-02 |

Date formats go through a formatter, not string building, so they can be localized later.

## 5. Shared labels

| Where | Text | Source |
|-------|------|--------|
| Top bar | Search †, + Create | NV-01 |
| Sidebar | For you, Recent, Starred, Filters, Spaces, More spaces, Customize sidebar | NV-02, P-02 |
| Common buttons † | Save, Cancel, Create, Delete, Close, Edit, Done | TT-04 for Save, Cancel |
| Empty field | Add… | Spec section 6 |
| Create dialog | Create another | WI-05 |
| Inline create | + Create | WI-06 |
| Required mark | Red asterisk, with "Required fields are marked with an asterisk" † at the dialog's top | WI-04 |
| Assign shortcut | Assign to me | Spec section 6 |
| Column empty | No work items. Create a work item to get started. | KB-03 |
| Progress | 21 of 27 done | Spec section 6 |
| Sprint header | Sprint 3 · 26 Oct – 30 Oct (87 work items) | SC-02 |
| Work log entry | {name} logged {duration} · {timeAgo} | TT-05 |
| Log work note | The original estimate for this work item was 24h | TT-04 |
| Edited comment † | edited | WI-07 |
| Shared sprint | from {board} | SC-07 |
| Swimlane, no assignee | Unassigned | SC-14 |
| Hidden statuses panel | Hidden statuses | WF-07 |

## 6. Message patterns †

| Case | Pattern | Example |
|------|---------|---------|
| Created, toast | {key} has been created, with key as a link | "PTB-61 has been created" (WI-05) |
| Saved, toast | Only when the result isn't visible on screen | |
| Field error | What's wrong, under the field | "Enter a summary" |
| Failed action | What failed, then what to do | "Couldn't move PTB-61. Try again." |
| Wrong sign-in | One generic message (US-01) | "Incorrect username, email or password." |
| Permission denied | State it, then who can help | "You don't have permission to view this. Ask a space admin for access." |
| Not found | Same for missing and not visible, so nothing leaks (PLAN.md 6.1) | "This work item doesn't exist, or you don't have access to it." |
| Delete confirmation | Title names the thing; button repeats the verb | "Delete PTB-61?" with Delete and Cancel |
| Loading | Skeletons; no "Loading…" text except for screen readers | |

## 7. Accessibility text

- Every icon-only control has an `aria-label` using its visible tooltip text: "More actions", "Notifications, 3 unread" †.
- Keep the same words in the tooltip and the label.
- Status changes on a board are announced in a live region: "PTB-61 moved to In Progress" †.

## 8. Screen labels (DS-2) †

All designer wording unless a requirement is named. The screen specs in `screens/` say where each goes.

### Shell
| Where | Text |
|-------|------|
| Skip link | Skip to main content |
| Landmark | Main |
| Home link label | {productName} home |
| Search placeholder | Search |
| Settings menu | Settings; Users; Statuses; Workflows; Custom fields; User groups; Time tracking |
| Profile menu | Profile; My timesheet; Sign out |
| Sidebar controls | Create space; Star space; Remove star; Space settings; More actions |
| Sidebar states | Couldn't load spaces.; No spaces yet.; No boards; Try again |
| Recent flyout | View all; Nothing viewed yet. |
| Starred flyout | Spaces; Boards; Filters; View all; Nothing starred yet. Star a space or board to find it here. |
| Filters flyout (Phase 2) | View all filters; No starred filters. |
| Flyout error | Couldn't load this list. |
| Customize | Customize sidebar; Recent; Starred; Filters |
| Collapse, resize | Collapse sidebar; Expand sidebar; Resize sidebar |
| Not found page | Title: Page not found. Body: as section 6, by object; for a route, "This page doesn't exist, or you don't have access to it." Action: Go to For you |
| Permission denied page | Title: You don't have access. Body: as section 6. Action: Go to For you |
| Server error page | Title: Something went wrong. Body: This page didn't load. Try again. Action: Try again |
| Failed sign-out toast | Couldn't sign out. Try again. |

### Sign-in
| Where | Text |
|-------|------|
| Tab title page | Sign in |
| Title | Sign in to {productName} |
| Fields | Username or email; Password |
| Password toggle | Show password; Hide password |
| Button | Sign in |
| Help line | Forgot your password? Ask a site admin to reset it. |
| Field errors | Enter your username or email; Enter your password |
| Wrong details (section 6) | Incorrect username, email or password. |
| Rate limit | Too many attempts. Wait a few minutes and try again. |
| Server | Couldn't sign in. Check your connection and try again. |
| Session ended | Your session has ended. Sign in again to continue. |

### For you
| Where | Text |
|-------|------|
| Title | For you |
| Tabs | Assigned to me; Recent; Starred; Watching |
| Columns | Key; Summary; Space; Status; Priority; Assignee; Due; Viewed; Updated |
| Groups | Boards; Spaces |
| Star | Remove star; Star |
| Overdue label | Overdue, due {date} |
| Pagination | Load more |
| Empty, assigned | Nothing assigned to you / Work items assigned to you show up here. |
| Empty, recent | Nothing viewed yet / Work items you open show up here. |
| Empty, starred | Nothing starred yet / Star a space or board to find it here. / View spaces |
| Empty, watching | Nothing watched yet / Watch a work item to follow its changes here. |
| Error | Couldn't load this list. / Try again |

### Space directory
| Where | Text |
|-------|------|
| Title, action | Spaces; Create space |
| Toolbar | Search spaces; All categories; All leads; Clear filters |
| Columns | Name; Key; Lead; Category |
| Star labels | Star {name}; Remove star from {name} |
| Live region | {n} spaces; 1 space; No spaces match |
| Empty, member | No spaces yet / You aren't a member of any spaces. Ask a site admin to add you. |
| Empty, admin | No spaces yet / Create a space to get started. / Create space |
| No results | No spaces match / Try a different search or clear the filters. / Clear filters |
| Error | Couldn't load spaces. / Try again |

### Tab bar
| Where | Text |
|-------|------|
| Tabs | Summary; Backlog; Kanban board; Active sprints; List; Components; Releases (SP-05, KB-01); More |
| More menu | Hidden; Customize tabs |
| Star | Star board; Remove star |
| Dialog | Customize tabs / Choose which tabs you see in this space, and their order. This only changes your view. |
| Dialog controls | Move {tab} up; Move {tab} down; This tab is always shown; Reset to default; Cancel; Save |
| Live region | {tab} moved to position {n} of {total} |
| Failure | Couldn't save your tabs. Try again. |
| No boards | This space has no boards yet. |

### Notifications
| Where | Text |
|-------|------|
| Bell | Notifications; Notifications, {n} unread |
| Panel | Notifications; Close; Direct; Watching (NT-01); Mark all as read; Mark as read; Unread; New notifications |
| Events | {actor} mentioned you in {key}; {actor} assigned {key} to you; {actor} commented on {key}; {actor} changed the status of {key} to {status}; {actor} assigned {key} to {assignee}; {actor} unassigned {key}; {actor} updated {field} on {key}; {actor} logged {duration} on {key} (Phase 2) |
| Empty, Direct | No notifications / Mentions and work assigned to you show up here. |
| Empty, Watching | No notifications / Changes to work items you watch show up here. |
| Error | Couldn't load notifications. / Try again |
| Failed mark read | Couldn't mark as read. Try again. |

## 9. Screen labels from DS-3 on

From DS-3 on, each screen spec in `screens/` quotes its labels, messages and confirmations in double quotes, and **quoted text there is exact**. FE moves it into `en-US.json` under the screen's name. Rules in sections 1 to 7 still apply. Shared wording these screens add:

| Where | Text |
|-------|------|
| Deleted user (P-29) | Former user |
| Forced password change (P-30) | Set a new password; Use 8 to 128 characters.; Save password |
| Unsaved changes | Discard changes? / Keep editing / Discard |
| Required marker line | Required fields are marked with an asterisk |
| Copied link | Link copied |

## 10. Review of FE-0's strings (`client/src/i18n/en-US.json`)

Strings FE wrote without a source. Unlisted ones are accepted as written, and become the wording of record.

| Key | Decision |
|-----|----------|
| `topBar.create` | Change to "Create". The plus is the `Plus` icon; "+ Create" in specs describes the rendered pair. Same for `common.inlineCreate` |
| `common.retry` | Change to "Try again", used for every retry control. Specs saying "Retry" mean this |
| `field.durationInvalid` | Accepted: "Enter a duration such as 2w 4d 6h 45m." It replaces "Enter a time such as 2h 30m." in `create-dialog.md` |
| `lozenge.failed` | Accepted as the fallback when no key is known. With a key, use `workItem.moveFailed` |
| `dialog.unsavedTitle`, `unsavedBody` | Accepted: "Discard changes?" and "Your changes haven't been saved." They replace "Discard your changes?" in the specs. The create dialog's own "Discard this work item?" stays |
| `empty.columnTitle` | Remove. An empty board column shows only the KB-03 sentence, so it isn't said twice |
| `toast.region` | Change to "Messages", so that it doesn't share the bell's name "Notifications" |
| `message.permissionDenied` | Accepted for space pages. Add `message.permissionDeniedSite`: "You don't have permission to view this. Ask a site admin for access." for `/settings/*` |
| `menu.empty`, `table.empty` | Accepted as fallbacks. Specs hide empty menus and give tables their own empty states, so these shouldn't normally show |
| `app.placeholderTitle`, `placeholderBody` | Development only. No route may show them at a gate (P-02): unbuilt routes are absent |
| `progress.time*` | Confirmed by DS-9 (`screens/time-tracking.md` section 6) |

## 11. Reports and dashboards labels (DS-11) †

Quoted text in `screens/reports-tab.md`, `scrum-reports.md`, `general-reports.md`, `charts.md` and `dashboards.md` is exact (section 9). FE keeps it under `reports.*` and `dashboards.*`. Shared wording:

| Where | Text |
|-------|------|
| Tab | Reports |
| Report names | Burndown chart; Burnup chart; Sprint report; Velocity chart; Completed sprints; Epic burndown; Release burndown; Version report; Cumulative flow diagram; Control chart; Created vs resolved; Average age; Time tracking report; User workload; Pie chart |
| Report groups | Sprint reports; Epics and releases; Flow and delivery; Work and people |
| Navigation | All reports; Report |
| Chart controls | Show data table; Hide data table; Refresh; Period; Group by; Show cumulative totals; Include done work items; Include backlog |
| Period options | Last 7 days; Last 14 days; Last 30 days; Last 90 days; Last 365 days; Custom range; Choose a range of 365 days or less. |
| Units | story points; hours; work items; the custom field's name |
| Series | Remaining; Guideline; Done; Total scope; Work done; Committed; Completed; Not completed; Created; Resolved; Scope; Forecast; Average; Other; None |
| Scope-change legend | Added to the sprint; Removed from the sprint; Estimate changed |
| Banners | {status} is in the last column but isn't final, so its work items aren't counted as done in reports.; {n} work items have no {statistic} and count as 0.; This list changed since the chart was drawn. {n} work items now.; Showing weekly totals. |
| Chart states | Couldn't load this chart.; Try again; Chart updated |
| Drill | {n} work items; Open in search; Couldn't load these work items.; Refresh chart |
| Dashboards | Dashboards; Create dashboard; My dashboards; Shared with me; Add gadget; Add a gadget; Edit layout; Save layout; Share; Set as default; Remove as default; Copy dashboard; Default; Shared; Layout; Configure; Remove |
| Gadgets | Filter results; Assigned to me; Sprint burndown; Created vs resolved; Pie chart; Recent activity |
| Shared view-only line | {owner} shared this dashboard with {Group or Space: name}. You can view it but not change it. Work items shown follow your own permissions. |
| Unavailable gadget | This gadget's {filter or board} isn't available. |
| Dashboard empty | This dashboard is empty / Add gadgets to see your work at a glance. |
| Live region | {name} added.; {title} moved to column {n}, position {m} of {total}; Editing layout; Layout saved |

## 12. Email strings (DS-12) †

Server-side resource strings (N-I18N), kept under `email.assignment.*` in the backend's `en-US` resource file, not in the client's `en-US.json`. Placeholders use `{name}`. The voice follows sections 1 to 4: sentence case, "work item", no "please" or "sorry", dates as "4 Nov" (with the year when it isn't the current one), middle dot "·" between parts, plural by count. Quoted text in `screens/email-notifications.md` is exact.

| Key | Text |
|-----|------|
| `subject.single` | [{productName}] {actor} assigned you {key}: {summary} |
| `subject.singleNoActor` | [{productName}] {key} was assigned to you: {summary} |
| `subject.groupedOneActor` | [{productName}] {actor} assigned you {count} work items |
| `subject.groupedManyActors` | [{productName}] {count} work items were assigned to you |
| `senderName` | {productName} |
| `preheader.single` | {key} · {summary} |
| `preheader.grouped` | {count} work items assigned to you |
| `heading.single` | {actor} assigned {key} to you |
| `heading.singleNoActor` | {key} was assigned to you |
| `heading.groupedOneActor` | {actor} assigned {count} work items to you |
| `heading.groupedManyActors` | {count} work items were assigned to you |
| `label.assignedBy` | Assigned by |
| `label.space` | Space |
| `label.priority` | Priority |
| `label.dueDate` | Due date |
| `value.noPriority` | No priority |
| `value.noDueDate` | No due date |
| `value.overdue` | (overdue) |
| `value.formerUser` | Former user |
| `button.openItem` | Open {key} |
| `button.viewAll` | View all assigned to me |
| `row.assignedBy` | Assigned by {actor} |
| `row.priority` | {priority} priority |
| `row.due` | Due {date} |
| `row.noDueDate` | No due date |
| `row.more` | and {count} more |
| `text.openItem` | Open {key}: |
| `text.viewAll` | View all assigned to me: |
| `text.more` | and {count} more: |
| `footer.single` | You received this email because a work item was assigned to you in {productName}. |
| `footer.grouped` | You received this email because work items were assigned to you in {productName}. |

**Truncation.** A summary or name that is cut ends in one "…" character, never three dots and never mid-word where a space is available.
