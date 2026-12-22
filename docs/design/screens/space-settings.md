# Space settings (DS-3)

Status: **Ready**. Requirements: U-SET, SP-03, US-06, US-07, P-02, A-05. BE-2 contract isn't published yet.

**Best effort (P-01).** Layouts are designer assumptions.

**PO decision P-39:** only site admins archive or delete spaces, and archived spaces are hidden from members.

## 1. Frame

**Route:** `/spaces/KEY/settings/{page}`. `/spaces/KEY/settings` goes to `details`. Opens from the space "…" menu. **Tab title:** `{page} · {spaceName} settings – {productName}`.

**Who.** Holders of Administer space, plus site admins. Others get the shell's permission-denied page (403). Non-members get not-found (P-14).

Shell's sidebar stays. Main is split:

| Part | Spec |
|------|------|
| Settings nav | 200 px, 1 px right border, padding 16 px 8 px. First a link with `ChevronLeft`: "Back to space". Then heading "Space settings" in `label`. Rows 32 px, as sidebar item rows |
| Page | Padding 24 px, width up to 960 px. Breadcrumb "Spaces / {space} / Space settings", then `h1` page name |

**Pages, in order:** Details, Summary, Work types, Workflows, Fields, Priorities, People, Permissions, Versions, Components.

**Absent (P-02):** Notifications, Automation, Development tools. They aren't in the nav, and their routes are not-found. Summary's overview also leaves out notifications.

**Common.** Tables per `components.md`. Toast only when the result isn't visible. Loading: skeleton of the page's layout. Load error: error banner with Try again, nav stays. Failed save: message in the dialog, or failed-action toast for a row action.

## 2. Details

A form, 600 px, with Save. Name*; Key (read-only once the space has items, with helper "The key can't change once work items exist."; otherwise editable, rules as `create-space.md`); Lead*; Category; Description; Icon; Default assignee (Radio group: "Unassigned", "Space lead").

**Danger area, site admins only (P-39).** 32 px below, 1 px top border. `sectionTitle` "Archive or delete". Default button "Archive space"; Danger button "Delete space". See `/settings/spaces` for the rules.

## 3. Summary

Read-only overview, 2-column grid of cards (`radius.container`, 1 px border, padding 16 px). Each has a title link to its page and a short list: Work types (tile and name), Workflows (type to workflow), Fields (count per type), Priorities (icon and name), Roles (name and people count), Permissions (link only), Versions (unreleased count, next release date), Components (count).

## 4. Work types

Table: tile, Name, Level, Workflow (link to page 5), Fields shown (count), "…". Default types: Epic, Story, Task, Bug, Sub-task. Primary "Add work type".

**Add or edit** (600 px): Name*; Icon (Radio grid from `foundations.md`'s work type set plus 4 spare †: `Flag`, `FileText`, `Wrench`, `Star`), tile colour from a fixed list of `color.workType`; Description template (Rich-text, compact, optional), used by the create dialog. **New types are always level 0** (WI-01): there's no level control. Epic and Sub-task can't be removed or relevelled.

**Remove from this space.** If no items use it: confirm. If items do: dialog "Move {n} work items to another type first", with a Select of level-0 types and a Remove button; workflow differences follow `migration-mapping.md`.

## 5. Workflows

See `workflow-admin.md` section 5.

## 6. Fields

Select at top: "Work type". Table rows draggable with `GripVertical` and Move up, Move down buttons: Field name, Type, Shown (Checkbox), Required (Checkbox), per that work type. Summary, Work type and Status are always shown and required: checkboxes checked and disabled. Status and resolution can't be required, as they're system-driven. Custom fields join in Phase 2: `custom-fields.md` section 3. Save and Cancel at the bottom. Sprint, Story points and time fields appear as they land in Phase 2.

## 7. Priorities

Ordered list, draggable, with Move up, Move down. Row: priority icon, Name, Default (Radio), "…". Default five: Highest to Lowest, Medium as default †. "Add priority": Name*, Icon from the five glyphs. Delete: if items use it, dialog "Move {n} work items to:" with a Select. The last priority can't be removed; nor can the default until another is chosen.

## 8. People

Toolbar: Search people; Select "All roles"; Primary "Add people". Table: avatar and name, Email, Role (Select inline, compact), "…" with Remove. Deactivated users show their deactivated avatar and can't be added.

**Add people** (600 px): multi user picker, Select role (default Member), Cancel, Add. Already-members are excluded.

**Remove:** confirm "Remove {name} from {space}?" "They'll lose access, including to work assigned to them." One role per person, as `space_members` holds one. The last Administrator can't be removed or changed, unless a site admin does it: message "A space needs at least one Administrator."

**Empty:** can't be, in normal use. No results: Clear filters.

## 9. Permissions

Matrix, sticky first column and header. Rows: the 11 permissions of US-07, in spec order. Columns: Administrator, Member, Viewer, then custom roles. Cells: Checkbox with `aria-label="{permission} for {role}"`. Defaults per US-07, resettable with "Reset to default". **Exception (P-93):** the default Administrator role does not hold Delete work items or Edit all work logs, as in Integra's Jira; site admins hold both in every space. Save, Cancel at the bottom; each space has its own copy (A-05).

**Administer space for Administrator** is checked and disabled, so a space can't lock itself out. Header "…" for custom roles: Rename, Delete. Delete with members: Select "Move {n} people to:". **Add role:** Name*, unique, starting with no permissions. Example placeholder names per US-06: Developer, QA, SME; none is seeded by this screen.

Phase 1 still shows Manage sprints, Log work and Edit all work logs: they're stored now, used in Phase 2. Helper under the table: "Sprints and work logs arrive in a later release." Remove it in Phase 2.

## 10. Versions, Components

**Versions.** Table: Name, Status (Tag: Unreleased, Released, Archived), Start date, Release date, Items count, "…" with Edit, Release or Unrelease, Archive or Unarchive, Delete. "Add version" (400 px): Name*, unique; Start date; Release date. Delete: "{n} work items lose this version." The Releases tab (DS-6) reads the same data.

**Components.** Table: Name, Lead, Default assignee (Radio-derived text: Component lead, Space default, Unassigned), Items count, "…" Edit, Delete. "Add component" (400 px): Name*, unique; Lead; Default assignee. Delete: "{n} work items lose this component."

**Components tab.** `/spaces/KEY/boards/ID/components` shows this same table inside the tab bar's frame. Holders of Administer space get Add and "…"; others read only. Empty: `Package`, "No components yet".

## 11. Spaces admin

**Route:** `/settings/spaces`, site admins only. `h1` "Spaces". Content tabs in the URL query: Active, Archived, Trash.

| Tab | Columns | Actions |
|-----|---------|---------|
| Active | Name, Key, Lead, Items | Archive; Delete |
| Archived | Name, Key, Lead, Archived on | Restore; Delete |
| Trash | Name, Key, Deleted on, Purged on | Restore |

Purged on is deleted date plus 60 days (SP-03). Confirmations: "Archive {name}?" "It disappears from lists and search until restored. Nothing is deleted." / "Delete {name}?" with "It moves to Trash and is permanently deleted after 60 days." The delete dialog needs the space key typed, as it covers everything in the space †. Empty text per tab: "No archived spaces", "Trash is empty".

## 12. Tablet

Under 1024 px the settings nav becomes a Select at the top of the page. The Permissions matrix scrolls sideways with its first column sticky.

## 13. Archived spaces (P-39)

An archived space is hidden from members: it leaves the sidebar, directory, search and For you, and its URLs show the not-found page, until a site admin restores it from `/settings/spaces`.
