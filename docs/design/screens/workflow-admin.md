# Workflow admin: list, editor, per-type scheme (DS-5, critical)

Status: **Ready**. Requirements: WF-03, WF-04, WF-05, WF-06, P-08, P-21, P-22, P-23, P-26; PLAN 5.4, 5.6, scenario 8. Mockup: `docs/design/mockups/ds4-5.html#workflow`, `#canvas`. BE-3 contract isn't published yet.

**Best effort (P-01).** Jira's editor wasn't available for reference.

**PO-pending:** who edits workflows (US-05 and US-07 disagree), and whether the default workflow is locked (section 6). Provisional rules are below.

**Nothing here comes from `workflow-proposal.md` (P-22).** The UI offers no team workflow, template or seeded rule (P-26).

## 1. Workflows list

**Route:** `/settings/workflows`. **Site admins only** (provisional). `h1` "Workflows"; Primary "Create workflow". Table: Name; Statuses count; Used by (spaces and types count, with tooltip); State Tag ("Published", "Draft changes"); "…" Edit, Copy, Delete. Delete is allowed only when unused.

**Create workflow** (400 px): Name*, unique; Description. It starts with To Do only †, and opens in the editor as a draft. Copy: name "Copy of {name}".

The seeded **Default workflow** shows a `Lock` icon: To Do, In Progress, Done, each with allow all, for all work types (P-22).

## 2. Editor frame

**Route:** `/settings/workflows/ID`. Full main area; **Tab title:** `{name} – {productName}`.

| Part | Spec |
|------|------|
| Header | Breadcrumb "Workflows / {name}". `h1` name, Inline edit. Tag "Draft" if there are unpublished changes. Right: Default "Discard draft", Primary "Publish" |
| View switch | Radio-styled pair: **List** (default), **Diagram**. In the URL, `?view=`. Same data, same draft. **List alone covers every action,** and is the accessible path (PLAN 5.4 says the canvas may slip; list may not) |
| Add row | "Add status" and "Add transition" buttons |
| Right pane | 360 px, details of the selected status or transition, in both views |

**Drafts.** Each change saves to one server-side draft per workflow †. Items use the published version until Publish. Two admins share a draft; if someone published since, a banner: "This workflow changed. Reload to see the latest." Leaving keeps the draft.

## 3. List view

Table, one row per status in this workflow, in order:

| Column | Content |
|--------|---------|
| Status | Lozenge. Initial status has Tag "Start"; final status has Tag "Final" |
| Category | Text |
| Transitions out | One line per transition: name, `ArrowRight`, target lozenge; click selects it |
| Allow all | Tag "Any status" when set |
| "…" | Set as start; Remove from workflow |

**Add status** (Popover): async Select of site statuses not yet here; last option "Create status", opening the `status-admin.md` dialog. Workflows can't invent a status of their own: all are site-wide (WF-02).

**Add transition** (Popover): From*, To*, Name*, default the target's name. A pair can hold several transitions, as with two resolution choices into one status.

**Keyboard.** The rows and lines are ordinary links and buttons. No drag is needed.

## 4. Right pane: details

**Status selected.** Name and category, read-only, with link "Edit in Statuses". Checkbox "Allow all statuses to transition to this one" (WF-05), which adds an implicit "any" transition, named for the status, and editable in the same way. Button "Remove from workflow".

**Transition selected.** All per WF-04:

| Section | Controls |
|---------|----------|
| Name* | Text. "Shown as the menu text." From and To as Selects |
| Conditions | "Who can do this": Radio group "Anyone with the Transition permission" (default), "Only these roles", "Only the assignee". Roles: multi-select of role names, as defaults plus all names used by any space †, since a workflow can span spaces. Disallowed moves are hidden on the item (WF-04) |
| Validators | "Required before moving": multi-select of fields; Checkbox "Require a comment". These open the Transition dialog (`work-item-view.md` section 6) |
| Post-functions | "After moving": Checkboxes "Assign to reporter", "Clear assignee". **"Set resolution":** Select Done, Won't Do, Duplicate (A-09) |

**Set resolution rule (P-21).** The control **exists only if the target status is final.** Otherwise the row reads, in `small`: "Available only when moving to a final status. {status} isn't final." with a link to Statuses. Entering any final status sets Done on its own, so the select is needed only for another value. For that, add a second transition, for example "Won't do", into the same status.

**If a final flag was later removed** with this rule already set: the transition shows a warning message: "{status} is no longer final, so this does nothing." The rule is kept, and doesn't run.

**Nothing is prefilled.** All rule types default to off (P-26).

## 5. Diagram view

Canvas `surface.sunken`; pan by drag on empty space; zoom buttons. Status boxes: 160 by 40 px, `radius.container`, white, 2 px left edge in category colour †, lozenge inside. Start: a small dot with an arrow into it. Allow-all: a small "Any" pill on the box's top. Transitions: 2 px arrows `text.subtle`, labelled by name in `small`; selected in `brand.primary`.

| Action | Result |
|--------|--------|
| Drag from a box's edge handle to another box | Draws a transition, and opens its pane with name focused (WF-03) |
| Drag a box | Positions it. Saved in the draft. Positions carry no meaning |
| Click box or arrow | Selects; opens the pane |
| Delete key, on selected | Removes, with the same checks as List |
| Tab, arrows | Boxes and arrows are in Tab order; arrow keys move a selected box by 8 px. Connecting is by "Add transition", so it isn't drag-only |

First layout is automatic, in a left-to-right flow by category. Built with SVG, or a library FE chooses, with no Atlassian package. **Announce:** `aria-label` on the canvas: "Workflow diagram. List view has the same information."

**Validation at Publish.** Shown as an error banner naming the items, blocking:
- "Set a start status."
- "{status} can't be reached." Every status needs a path from the start.
- "Add at least one final status" is a warning, not a block: nothing could be resolved.

**Publish.** If nothing requires migration: dialog "Publish {name}?" "Used by {n} spaces. Changes apply at once." With removed statuses that hold items: `migration-mapping.md` first. On success, toast, and the draft clears.

**Discard draft:** "Discard your changes?" with Keep editing, Discard.

## 6. Provisional, with the PO

**Who edits.** US-05 gives workflows to site admins, while US-07's Administer space says "settings, workflows, boards". Provisional: site admins edit; space admins choose which workflow each type uses (section 7) and can open the editor read-only.

**The default workflow is locked:** read-only, with a banner "This is the default for new spaces (P-08). Copy it to make changes." and a "Copy" button. So editing can't change what a new space gets.

## 7. Space settings: Workflows page (WF-06)

**Route:** `/spaces/KEY/settings/workflows`. For Administer space holders.

Table, one row per work type in the space: tile and name; Workflow (Select of published workflows, compact); Statuses count; link "View" to the editor.

Default: every type on the default workflow, bugs included (P-22).

**Changing a row.** Save is per row. If no items are affected, it applies with a toast. If items of the type sit in statuses missing from the new workflow, `migration-mapping.md` opens first.

**A new status arriving via a workflow** doesn't show on boards until placed; it sits in Hidden statuses (WF-07). Toast adds: "Add its statuses to your boards in Configure columns."

## 8. States

| State | Treatment |
|-------|-----------|
| Loading | Skeleton of table or canvas |
| Empty list | Can't be, as the default exists |
| Load error | Banner, Try again |
| Not found | Shell's page |
| Not site admin, editor | Read-only: no Add, pane controls plain, no Publish, banner "Only site admins can edit workflows." |
| Save failure | Toast; change undone in the draft view |
| Tablet | Under 1024 px, the pane becomes a Side panel over the content; Diagram is view-only with List for edits † |
