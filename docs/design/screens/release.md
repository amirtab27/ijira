# Release and Releases tab (DS-6)

Status: **Ready**. Requirements: KB-06, P-20, P-35, U-SET versions. Mockup: `docs/design/mockups/ds6.html#releases`. BE-6 contract isn't published yet.

**Best effort (P-01).**

## 1. Release dialog (KB-06)

**Opens from** the Kanban board's "…" menu, "Release". For holders of Administer space only (P-46), as releasing creates and changes versions, which only they manage in settings. Shown only on Kanban boards; Scrum boards release through their versions (DS-8).

Modal, 600 px. Title "Release".

| Part | Spec |
|------|------|
| Sentence | "{n} work items in {lastColumn} will be released and leave the board." |
| Version | Radio group: "New version" (default) with Name* (default "{boardName} {date}" †, unique) and Release date (default today); or "Existing version" with a Select of unreleased versions in the space |
| Description | Optional, multi-line |
| Item list | Collapsible "Show work items", up to 50 rows then "and {m} more": tile, key, summary |
| Footer | Cancel; Primary "Release" |

**Rule.** "Released" means every item **in the last column**, whatever its status or final flag (KB-06). Each gets the version as a fix version, and the version is marked released. The items leave the board, and show under Releases.

| State | Treatment |
|-------|-----------|
| Last column empty | "…" item is still shown; the dialog says "There's nothing in {lastColumn} to release." with Close only |
| Name taken | "A version with this name already exists." |
| Submitting | Primary loading; closing blocked |
| Failure | Error at the top; nothing changed |
| Success | Close; toast "{version} released: {n} work items." with a link to the Releases tab |

## 2. Releases tab

**Route:** `/spaces/KEY/boards/ID/releases`. On both board types (P-35). Space-wide versions (same data as space settings Versions).

A toolbar: Search "Search versions", Select "Unreleased and released" (default), "Unreleased", "Released", "Archived". Right: Primary "Create version" for Administer space holders (same dialog as `space-settings.md` section 10).

Table, 40 px rows:

| Column | Content |
|--------|---------|
| Version | Name, as a toggle to expand its items |
| Status | Tag: Unreleased, Released, Archived |
| Progress | Segmented Progress bar by category of its items, 160 px, with text "{n} of {m} done" (by category, P-07) |
| Start date, Release date | Dates. An unreleased version past its release date shows the date in `danger.default` with `TriangleAlert`, "Overdue" † |
| (actions) | "…" Edit, Release or Unrelease, Archive, Delete, for Administer space holders |

Order: unreleased by release date, undated last; then released, newest first.

**Expanded version.** Rows of its items as in For you's table (tile and key, summary, status, assignee). Click opens the side panel. Released items from the Kanban board are found here.

| State | Treatment |
|-------|-----------|
| Loading | Skeleton rows |
| Empty | `Package`, "No versions yet", "Versions group work items into a release." Action "Create version" for those allowed |
| No results | "No versions match", Clear filters |
| Error | Banner with Try again |

## 3. Sub-filter (KB-06)

Set in Board settings (`board-admin.md`): items in a **final status** whose **resolved time** is more than N days ago (default 14) are hidden from the board (P-20). They aren't released, and still appear in search and on the item. Nothing on the board marks the hidden count †.
