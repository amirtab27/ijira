# Site status admin (DS-5, critical)

Status: **Ready**. Requirements: WF-01, WF-02 as reworded, US-05, P-07, P-21, P-22, P-23, P-24; PLAN 5.6, scenario 8. Mockup: `docs/design/mockups/ds4-5.html#statuses`. BE-3 contract isn't published yet.

**Best effort (P-01).**

**PO-pending:** whether a status outside the Done category may be final (section 4). Provisional: no.

**Route:** `/settings/statuses`. **Tab title:** `Statuses – {productName}`. **Site admins only.** Others: shell's permission-denied page; API refuses too.

## 1. Layout

Main, up to `layout.contentMaxWidth`, padding 24 px. `h1` "Statuses", with Primary "Create status" at the right. Sentence below: "Statuses are shared across all spaces. The category sets colour and progress. Only a final status gets a resolution."

Toolbar: Search statuses 240 px; Select "All categories". Table, 40 px rows, A to Z by category then name:

| Column | Width | Content |
|--------|-------|---------|
| Name | Rest | Lozenge with the name, in category colour |
| Category | 140 px | "To Do", "In Progress", "Done" as text |
| Final | 100 px | Toggle switch, `aria-label="{name} is final"`. For non-Done rows: absent, en dash |
| Workflows | 120 px | Count, tooltip listing names |
| Work items | 120 px | Count, across all spaces |
| (actions) | 48 px | "…" Edit; Delete |

The seed holds exactly three: To Do, In Progress, Done; only Done final (P-22, P-23). The screen gives them no special treatment beyond the rules in section 5. **No team statuses are prefilled or offered.**

## 2. Create status

Modal, 400 px, title "Create status".

| Field | Control | Rule |
|-------|---------|------|
| Name* | Text | 1 to 60 †; unique ignoring case: "A status with this name already exists." |
| Category* | Radio group, each with a sample lozenge: To Do, In Progress, Done | No default, so a choice is deliberate |
| Final status | Checkbox, off by default (P-21). Shown only with Done. Helper: "Work items here get a resolution and count as completed." | |

**Footer.** Left: Checkbox "Create another", as an admin will add many in one go (scenario 8, 27 statuses). Right: Cancel, Create. Ticked: dialog stays, name clears, category stays, and the row appears behind.

## 3. Edit status

Same dialog, title "Edit status", with Save. **Renaming changes neither category nor final flag** (WF-01), and its helper says: "Renaming updates every workflow and board using this status."

**Changing category** of a status in use: confirm in the dialog's message banner: "{n} work items change colour and progress counts. Their resolution doesn't change." Final-flag rule as below.

## 4. Changing the final flag (P-24)

Toggling, in the table or dialog, always confirms. Nothing moves; items change where they sit, immediately.

**Marking final.** Dialog 400 px, title "Mark {name} as final?"
- With items: "{n} work items in {name} get the resolution Done, dated now, and count as completed. This is recorded in their history."
- Also: "Their overdue warnings turn off, and their keys show struck through in backlogs." (P-17, P-18)
- With none: "Work items entering {name} will get a resolution."
- Buttons: Cancel, Mark as final.

**Unmarking.** Title "Remove final from {name}?"
- With items: "{n} work items in {name} lose their resolution and resolved date, and stop counting as completed. This is recorded in their history."
- If it's the **last final status**: warning banner "No status will be final. Nothing can be resolved until another is marked." It warns, but doesn't block.
- If transitions into it set a resolution: "{m} transitions set a resolution here, and stop doing so." (section 4 of `workflow-admin.md`)
- Buttons: Cancel, Remove final.

**During.** Toggle's saving state. The count is fetched as the dialog opens; a spinner stands in until then, with the confirm button disabled. Long recalculations don't block the screen: toast "Updating {n} work items…", then "{name} updated." On failure: toggle reverts; error toast "Couldn't update {name}. Try again."

**Provisional rule, with the PO.** Only a Done-category status can be final, so colour, progress and completion can't disagree. So moving a final status out of Done is refused in the dialog: "Remove final before changing the category."

## 5. Delete

Allowed only with no workflows and no items. Otherwise **Delete stays in the menu**; the dialog explains: "{name} is used by {n} workflows and {m} work items. Remove it from those workflows first." with links to each. Unused: "Delete {name}?" with Delete. This applies equally to To Do, In Progress and Done.

## 6. States

| State | Treatment |
|-------|-----------|
| Loading | 8 skeleton rows |
| No results | "No statuses match", Clear filters |
| Empty | Can't arise on a seeded site; if so `CircleDot`, "No statuses yet", Create status |
| Error | Banner "Couldn't load statuses." with Try again |
| Permission denied | As above |

**Tablet.** Under 1024 px, Workflows column is hidden.
