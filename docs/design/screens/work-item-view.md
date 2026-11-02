# Work item view (DS-4)

Status: **Ready**. Requirements: U-WIV, U-FLD, U-MNU, WI-01, WI-02, WI-07 to WI-10, WF-04, NV-04, N-KEYS, N-LIVE, P-02, P-04, P-07, P-17, P-22. Mockup: `docs/design/mockups/ds4-5.html#item`. BE-4 and BE-5 contracts aren't published yet.

**Best effort (P-01).** The structure is the spec's. Measurements and † items are designer assumptions, and Jira's layout hasn't been checked against a live screen.

**PO decision P-43:** archiving needs Delete permission and is restored from a banner on the item; Share copies the link.

## 1. Three forms

| Form | Opens from | Size | Layout |
|------|-----------|------|--------|
| Page | `/browse/KEY`, keys everywhere | Main area | Two columns |
| Side panel | Board card click (SC-13) | `layout.itemPanelWidth`, resizable 400 to 800 † | One column |
| Modal | Lists, as each list's spec says | 800 px, 90% viewport height | Two columns at 800 px; 1/3 for right |

Panel and modal add to their header: `Maximize2` "Open full page", and `X` "Close". They don't change the URL's path; they add `?item=KEY`, so that Back closes them and the link is shareable †. **Tab title:** `{key} {summary} – {productName}`, in all forms.

**Moved item (WI-02).** The old key's URL redirects to the new key. Show a dismissible information banner: "{oldKey} moved to {newKey}."

## 2. Page layout

```
| Breadcrumb                                   Watchers Share … |
| Summary, inline editable                                      |
| + child  link  attach  …                                       |
+--------------------------------------+------------------------+
| Left, flexible, min 480 px           | Right, 320 px          |
| Description                          | Status button          |
| Attachments (when any)               | Details panel          |
| Subtasks or Child work items         | More fields (collapsed)|
| Linked work items                    | Created / Updated      |
| Activity                             |                        |
```

Padding 24 px; columns 24 px apart. The two columns scroll together on the page †; the right column is sticky at the top when shorter. Sections are 24 px apart, each with a `sectionTitle` heading. Under 1024 px columns stack: right column's Status and Details go first, as `foundations.md` requires. Side panel uses the same stack.

## 3. Header

| Element | Spec |
|---------|------|
| Breadcrumb | `Spaces / {space} / {parent key} / {key}`. Parent is absent if none. Key is current. Collapses per Breadcrumbs |
| Right end | Watchers: Subtle button, `Eye` and count, opens Popover: list of watchers; "Watch" or "Stop watching"; add watcher user picker for Edit holders. Share: Icon button `Share2`. "…": Icon button, see section 8 |
| Summary | `itemTitle`, as `h1`. Inline edit, multi-line, max 255: "Summary can't be longer than 255 characters." Required: "Enter a summary" |
| Action row | 8 px below. Default compact buttons, 32 px, icon and label †: "Add child" (`ListPlus`), "Link" (`Link`), "Attach" (`Paperclip`). Hidden for a sub-task (Add child) or without Edit permission |

## 4. Left column

**Description.** Heading "Description". Rich-text, full variant. Read rendering; click to edit, with Save and Cancel below. Empty: "Add a description…". Work type's template fills in on create only. Viewers see no empty prompt.

**Attachments.** Absent until one exists. Heading with count. Grid, 160 px tiles: image thumbnail or file icon, name, size, date, author; hover shows Download and Delete. Click an image: Modal preview with previous, next; arrow keys. Drop anywhere on the view: overlay with dashed `brand.primary` border, "Drop files to attach". Limit 10 MB per file: "{file} is over 10 MB. Choose a smaller file." Upload row with progress, failure with Try again. Delete confirms.

**Subtasks or Child work items.** Heading "Subtasks" on level-0 items, "Child work items" on epics. **Absent on sub-tasks** (WI-01).
- Progress bar, with "{n} of {m} done", counted by status category (P-07), not by the final flag.
- Table: tile and key, Summary, Priority icon, Assignee avatar, Status lozenge (interactive, section 6). Rows 40 px. Order by rank †.
- Bottom row: "+ Create", inline create per `create-dialog.md`, type defaulting to Sub-task, or Story under an epic.
- Empty: heading stays when opened via Add child; otherwise absent.

**Linked work items.** Absent until one exists or Link is pressed. Grouped by wording: "blocks", "is blocked by", "relates to", "duplicates", "is duplicated by", "clones", "is cloned by". Row as child table, with a hover `X`, "Remove link". Add form: Select of the 7 wordings, then async search picking an item, then Link and Cancel. Own item excluded. Both items show the link. **Linked pages** (IN-03, Phase 2) sit beneath it: `search.md` section 8.

**Activity.** See section 7.

## 5. Right column

**Status button (section 6).**

**Details panel.** Collapsible heading "Details", open by default, persisted per user. Rows: `label`, 120 px, then value. Every value is Inline edit; without Edit permission, plain text. Empty: "Add…", except where noted.

| Field | Editor | Notes | Phase |
|-------|--------|-------|-------|
| Assignee | User picker. "Assign to me" link under it when not you | Active members of the space only. Non-members are not listed and can't be assigned, by any route (API, bulk change, inline edit) | 1 |
| Reporter | User picker | Defaults to creator | 1 |
| Priority | Select with icons | From the space's list | 1 |
| Parent | Async item search | Epic for level 0; level-0 for sub-task (required, no clear). Absent on epics | 1 |
| Labels | Multi-select, create by typing, autocomplete | | 1 |
| Components | Multi-select | | 1 |
| Fix versions | Multi-select | | 1 |
| Due date | Date only | Overdue per A-08: red and `TriangleAlert` when today or earlier, off in a final status (P-17) | 1 |
| Resolution | **Read-only**, never "Add…": en dash when none | System-set on a final status (P-07). A status at a Done-category non-final status correctly shows none | 1 |
| Sprint | Select | Absent until Phase 2, and on Kanban-only spaces | 2 |
| Story points | Number | Only per board setting | 2 |
| Original estimate | Duration | Phase 1 holds this alone; Phase 2 replaces it with the Time tracking block (`time-tracking.md` section 2) | 1 |

**More fields.** Collapsed. Affects versions, Start date, Flagged (Toggle, also Add flag), Custom fields (Phase 2: see `custom-fields.md` section 4; required ones sit in Details).

**Footer.** `small`, `text.subtle`: "Created {time}", "Updated {time}", and "Resolved {time}" when set. Right: "Configure" link to `/spaces/KEY/settings/fields`, for Administer space holders only.

**Absent (P-02):** Improve or actions area, Automation panel, Development. **Absent (P-04):** security level.

**Flagged item:** a `Flag` and "Flagged" Tag next to the status button.

## 6. Status button

Button, 32 px, filled with the status category's `bg` and `text` tokens, status name in normal case per `body`, weight medium, with `ChevronDown` †. Menu button pattern. Colour comes from category only (P-07).

**Menu.** Lists transitions allowed to this user, by **transition name** (WF-04), each followed by a lozenge of its target status. Disallowed ones are hidden. Footer item: "View workflow" for site admins †.

On the default workflow, any status moves to any other, with no rules (P-22, P-26): three statuses, two choices.

| Case | Behaviour |
|------|-----------|
| No validators | Applies at once, with optimistic update and Loading |
| Validators | Modal 600 px, title the transition name: only the required fields, and a comment if needed. Footer Cancel and the transition name. Required errors under fields |
| Entering a final status | Resolution appears: Done by default, or the transition's value (A-09, DS-5). No extra step |
| Leaving a final status | Resolution clears. Moves between final statuses keep the first resolved time (P-21) |
| Failure | Reverts, toast "Couldn't move {key}. Try again." Refused by a changed workflow: toast "This move is no longer allowed.", and the menu reloads |
| No Transition permission, or no transitions | Plain lozenge, no chevron |

## 7. Activity

Heading, then content tabs: All, Comments, History; **Work log joins in Phase 2** (`time-tracking.md` section 4). Right: Subtle toggle "Newest first" or "Oldest first", persisted per user. Newest first by default †. Paged: "Load more".

**Comment editor.** First in Comments and All, for Add comment holders: 32 px avatar and collapsed "Add a comment…". `M` focuses it. Rich-text, compact, `@` mentions, Save (Ctrl/Cmd+Enter) and Cancel. Mention lists active space members, and creates an in-app notification (P-05). The same applies to mentions in the description: a person newly mentioned there is notified once, as for a comment. Permalink anchor per comment for notification rows.

**Comment.** 32 px avatar, name in `bodyStrong`, relative time, "edited" with tooltip of when, when edited. Body. Below: "Edit", "Delete" for the author. Delete also for Administrators (A-10). Delete confirms: "Delete this comment?". Live arrivals appear at once, unless the reader is mid-edit (Inline edit rule).

**History entry.** 24 px avatar; "{name} changed {field}" and relative time; second line `{old} → {new}` with en dash for empty. Status values as lozenges. Includes resolution set and cleared; a change by a final-flag recalculation reads "Resolution changed because {status} was marked final" or "…no longer final" (P-24), with "System" † as author when no actor applies. Rich text changes say "changed Description", without a diff.

**All:** merged by time.

**Empties:** Comments "No comments yet."; History can't be empty, as creation is logged.

## 8. "…" menu

Items appear per permission and phase; `.` opens it (N-KEYS).

| Item | Icon | Condition | Behaviour |
|------|------|-----------|-----------|
| Log work | `Clock` | Phase 2, permission | DS-9 |
| Add flag, Remove flag | `Flag` | Edit | Immediate; history logged |
| Clone | `Copy` | Create | Dialog 400 px: Summary, prefilled "CLONE - {summary}" †; Checkboxes "Include sub-tasks", "Include links". Toast with new key. Creates a "clones" link |
| Move | `MoveRight` | Create in target, Delete in source † | Dialog 600 px: Space, Work type, and, if the status isn't in the target workflow, Status. Warns: "This gets a new key. The old link keeps working." Sub-tasks move along. Goes to the new key |
| Convert to sub-task | `ListTree` | Level-0, Edit, no sub-tasks of its own | Dialog: Parent*, level-0 in the same space; type Sub-task. Refused text if it has children |
| Convert to parent | `Bookmark` | Sub-task, Edit | Dialog: Work type*, level-0 |
| Archive | `Archive` | Delete permission (P-43) | Confirm "Archive {key}?" |
| Delete | `Trash2` | Delete | Danger. Confirm "Delete {key}?", naming sub-tasks if any: "Its {n} sub-tasks are deleted too." Key is never reused (WI-02). Then to the space's board, toast |
| Print | `Printer` | All | `window.print`, with a print stylesheet: no shell or actions, one column, Activity's Comments |
| Copy link | `Link` | All | Copies `/browse/KEY` absolute. Toast "Link copied" |

**Absent (P-04):** Word, XML, Excel exports. Excel arrives in Phase 3.

Epics don't offer Convert. Moving an epic's children is out: they keep their parent only if in the same space; the dialog warns: "{n} child items lose their parent." †

## 9. Share and archive (P-43)

**Share** copies the link and shows the toast "Link copied", the same as Copy link, since sending to someone needs email (Phase 4).

**Archive** needs Delete work items. Archived items leave boards, lists and search. Their URL still opens, with a warning banner "This work item is archived." and "Restore" for Delete holders. Nothing else is editable.

## 10. States

| State | Treatment |
|-------|-----------|
| Loading | Skeleton at final layout per form |
| Not found, no access | Same text: "This work item doesn't exist, or you don't have access to it." Page form: shell's page. Panel and modal: inside them |
| Load error | Server error treatment, with Try again |
| Read-only (Viewer) | Plain values; action row and comment editor absent; Copy link, Print and watch stay |
| Live update (N-LIVE) | Changes appear within 5 s without a reload. An open editor isn't overwritten; a banner on close: "Someone else changed this field. Showing the latest." |
| Save conflict or failure | Per Inline edit |

**Keys.** `A` opens Assignee; `I` assigns to me; `M` comment; `.` menu; Esc closes panel or modal.
