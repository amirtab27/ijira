# Create dialog and inline create (DS-4)

Status: **Ready**. Requirements: WI-04, WI-05, WI-06, WI-01, N-KEYS, P-22. Mockup: `docs/design/mockups/ds4-5.html#create`. BE-4 contract isn't published yet.

**Best effort (P-01).**

## 1. Dialog

Opens from "+ Create" or `C`. Modal, 800 px; title "Create work item". Top line: "Required fields are marked with an asterisk".

Fields in WI-04's order, one column, 560 px †:

| Field | Control | Default and rule |
|-------|---------|------------------|
| Space* | Select with search, spaces where the user can create | Current space, else last used, else first |
| Work type* | Select with tiles | Last used in that space, else Task † |
| Status | Read-only lozenge, label "Status", helper "Set by the workflow." | The workflow's initial status: To Do by default (P-22). Status changes by transitions only |
| Summary* | Text, focused on open | Max 255. "Enter a summary" |
| Description | Rich-text, full | Filled from the type's template (for example Description, then Expected outcome). Changing type replaces it only if unedited |
| Assignee | User picker with "Assign to me"; active members of the space only | Space's default assignee |
| Priority | Select with icons | Space's default |
| Labels | Multi-select with create | |
| Parent | Async search | Epics for level 0; level-0 items for Sub-task, required then with asterisk; absent for Epic |
| Due date | Date only | |
| Original estimate | Duration | Format 2w 4d 6h 45m; a bare number means hours (P-28). "Enter a duration such as 2w 4d 6h 45m." |
| Custom fields | Phase 2, required ones, by type | DS-10 |

Changing Space reloads type, assignee, priority and parent options, and keeps Summary and Description. Values no longer valid are cleared, with field-level errors on submit only.

**Footer.** Left: Checkbox "Create another". Right: Cancel, Primary Create.

**After Create.** Toast "{key} has been created", key as link. Ticked: dialog stays; Summary, Description and Original estimate clear, and the rest stays; focus to Summary. Unticked: closes. The current board updates by live events.

**Closing with content.** "Discard this work item?" with Keep editing and Discard.

| State | Treatment |
|-------|-----------|
| Options loading | Spinner rows per Select |
| Submitting | Per Modal |
| Server failure | Message at top, values kept |
| No space allows creating | "+ Create" stays, as it isn't known per space until loaded. Dialog body: Empty state "You can't create work items yet", "Ask a space admin for access." Close only |

## 2. Inline create (WI-06)

Used at the bottom of a board column, child table, and in Phase 2 a sprint and the backlog. Each host decides type defaults; layout is here.

| State | Treatment |
|-------|-----------|
| Rest | Subtle button, `Plus` and "+ Create" text as "Create" |
| Editing | Text field, placeholder "What needs to be done?", type tile select at left, Enter creates; Esc cancels |
| After Enter | Row appears, and the field stays open and cleared for the next one |
| Failed | Field keeps text, inline error "Couldn't create this. Try again." |

Summary alone is enough: required custom fields and other requirements send the user to the full dialog with the text kept: "This work type needs more details." Absent without Create permission.
