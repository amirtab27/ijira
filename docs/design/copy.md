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
- Status changes on a board are announced in a live region: "PTB-61 moved to QA In Progress" †.
