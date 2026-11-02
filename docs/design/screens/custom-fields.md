# Custom fields (DS-10)

Status: **Ready**. Phase 2. Requirements: WI-03, WI-04, U-SET (Fields page), SC-20 (numeric field as estimate), SE-03 (fields are queryable). Mockup: `docs/design/mockups/ds10.html#fields`. BE-10 contract isn't published yet.

**Best effort (P-01).** Layouts and † wording are designer assumptions from general knowledge of Jira Cloud. Which custom fields the team needs is set up later by an admin (P-23, P-25); none is seeded here.

## 1. The 11 types (WI-03)

| Type (label in the admin) | Stored as | On the work item and in forms | Notes |
|---------------------------|-----------|-------------------------------|-------|
| Text (single line) | `text` | Inline edit, single line, up to 255 characters | |
| Text (multi-line) | `paragraph` | Inline edit, multi-line plain text, up to 32,000 characters; read view keeps line breaks | |
| Number | `number` | Inline edit, number field. Decimal point allowed, no thousands separators when typing; shown with the user's locale | Usable as the board estimate (SC-20) |
| Date | `date` | Date picker, date only, no time zone (N-TZ) | |
| Date and time | `datetime` | Date picker with time, in the user's zone | |
| Select (single) | `select` | Select with search; clearable | |
| Select (multiple) | `multiselect` | Multi-select with removable tags | |
| Checkbox | `checkbox` | Toggle, saves on click. Never "empty": unticked is the value; so it isn't offered as required | |
| User | `user` | User picker (active members; deactivated users stay as current values) | |
| URL | `url` | Read view: link with the URL text, opens in a new tab with `rel="noopener noreferrer"` and an `ExternalLink` 16 px. Only `http` and `https`; others refused: "Enter a web address starting with http:// or https://." | |
| Labels | `labels` | Same control as the standard Labels field: free-text tags with suggestions | |

Empty read view shows "Add…" like every field. Edit controls and keyboard behaviour are those of `components.md`.

## 2. Site admin: Custom fields

**Route:** `/settings/custom-fields`. **Menu:** "Custom fields" in the settings menu (`shell.md`). **Tab title:** `Custom fields – {productName}`. Site admins only; others get the permission-denied page. Created field names are unique site-wide (case-insensitive).

### 2.1 List

| Part | Spec |
|------|------|
| Header | `pageTitle` "Custom fields"; right: Primary "Create field" |
| Toolbar | Search "Search fields"; Select "All types" (the 11) |
| Table | 40 px rows, order by name. Columns: Name (bold); Type (Tag-free text); Used in ("{n} spaces", tooltip lists them; "Not used" in `text.subtle`); Work items ("{n}" with a value); (actions) "…" |
| "…" menu | "Edit", "Contexts", "Options" (select types only), "Delete" (danger) |
| Empty | `SlidersHorizontal` icon, "No custom fields yet", "Custom fields hold information the standard fields don't." and a Primary "Create field" |
| No results | "No fields match", "Clear filters" |
| Loading, error | Skeleton rows; banner with Try again |

### 2.2 Create and edit field

Modal, 600 px. Title "Create field" or "Edit field". Footer: Cancel; Primary "Create" or "Save".

| Field | Spec |
|-------|------|
| Name* | Text, 1 to 60 characters; unique: "A field with this name already exists." Also can't equal a standard field's name or a query keyword: "That name is used by a standard field." |
| Type* | Select of the 11 labels. **Read-only after creation** with helper "The type can't change once the field is created." |
| Description | Optional, one line, up to 200 characters. Shown as helper text under the field on work items and in the create dialog |
| Options* | Only for the two select types: an ordered list, Section 2.3, at least one option |

### 2.3 Options (select types)

An editor of rows, each: `GripVertical` handle with Move up and Move down buttons, Text field (1 to 80 characters, unique within the field: "That option already exists."), and a "…" with "Disable" or "Enable", "Delete". "Add option" Default button at the bottom; Enter in the last field adds a row. Paste of several lines creates one option per line.

- **Disable** hides an option from choosers while the work items that hold it keep it; it shows in `text.disabled` with "(disabled)" in the edit list. This is the way to retire an option.
- **Delete** is offered only for options no work item uses. If items use it, the item reads "In use by {n} work items. Disable it instead." and has no Delete.
- Reordering saves with the field.

### 2.4 Contexts (where a field applies)

Opens from "…" > "Contexts". A side panel (the work item panel's frame), 640 px, title "{name}: contexts". Intro: "A field shows on work items in the spaces and work types listed here."

| Column | Content |
|--------|---------|
| Space | Name and key |
| Work types | "All work types" or the names, as Tags (up to 3 then "+N") |
| Default value | The default, rendered by type, or en dash |
| (actions) | "…" Edit, Remove |

"Add context" Default button: a modal, 400 px, "Add context", with Space* (Select), Work types (multi-select, empty means "All work types"), Default value (the type's control, optional). Saving adds one context per chosen work type, or one for all. A space and work type pair can appear only once: "This field already applies to those work types in {space}." Remove asks "Remove this context?" with "The field stops appearing there. Its stored values are kept." Cancel; Danger "Remove". If the pair is required in the space's Fields page, removal is refused: "Make the field optional in {space} first." †.

### 2.5 Delete a field

Confirmation, 400 px: "Delete {name}?" "It disappears from {n} spaces and its values on {m} work items stop appearing. This can't be undone." Cancel; Danger "Delete field". Blocked if a board uses it as its estimate: title "Can't delete {name}", "{board names} use it for estimates. Change their estimation first." Close. Success: toast "{name} was deleted." Saved queries that name it show an error when run (`search.md`).

## 3. Space settings: Fields page

`space-settings.md` section 6. When a custom field has a context in the space, it joins the table for each work type it applies to: Field name, Type, Shown, Required, and the order, like standard fields. Custom rows show the type in `text.subtle` under the name. A required custom field is always Shown (the Shown box is checked and disabled). Checkbox fields have Required disabled with tooltip "A checkbox always has a value." Saving a required field leaves existing items as they are; the next edit of such an item asks for the value (section 4).

## 4. On the work item and in Create (WI-03, WI-04)

| Place | Spec |
|-------|------|
| Work item, right column | Shown custom fields appear **in More fields** (`work-item-view.md` section 5) in the order from the Fields page. **Required** custom fields appear in Details, after the standard fields, so they can't hide. Label is the field name; the description is helper text. Empty required field: Details shows "Add…" with the danger outline and the text "Required" until set |
| Required on edit | Clearing a required field is refused: "{name} is required." Editing another field on an item whose required field is empty works; the empty required field is flagged only |
| Create dialog | After the standard fields and before Description's end: shown custom fields for that space and work type, in order, with the red asterisk if required (WI-04). Defaults from the context prefill. Required ones are validated on submit, with an error under each field "Enter a value for {name}." The inline create on boards and lists creates items only if no required custom field lacks a default; otherwise it sends the user to the dialog with "This work type needs more details." (`create-dialog.md`) |
| Clone and move | Clone copies values. Move to another space keeps values only for fields that apply there; the move dialog lists the fields that will be dropped |
| History | "{name} changed {field}" as for standard fields; the old and new values are rendered by type (checkbox: "Yes" or "No") |
| Search | Every custom field is a query field by its name (`search.md` section 3) and a column option |

## 5. Components used

Text field, Select, Multi-select, Date picker, Toggle, Table, Side panel, Modal, Tag, Message banner and Toast, all from `components.md`. No new tokens.
