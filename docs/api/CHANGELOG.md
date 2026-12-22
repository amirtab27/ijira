# iJIRA API changelog

Owned by BE, read by FE (PLAN.md section 6.1). The newest entry comes first. Every contract change gets an entry, and breaking ones are marked and name the affected FE package.

Each entry ends with the line `Contract: <hash>`, which `npm run openapi` prints. `npm run openapi:check` and `npm test` fail if `openapi.yaml` is out of date or the current contract has no entry.

## Access follows Integra's Jira (P-93)

No endpoint or field changed. Who may call four of them did. The default space Administrator role no longer holds Delete work items or Edit all work logs, so it cannot archive, restore or delete work items, edit or delete other people's work logs, delete other people's comments (`DELETE /comments/{id}` now needs Delete work items for a comment you did not write), or delete other people's attachments (`DELETE /attachments/{id}`, same rule). Site admins hold Delete work items and Edit all work logs in every space without a role. Migration 0019 removes the two permissions from existing Administrator roles. Item `permissions.delete` and a comment's `canDelete` follow the same rule. FE: no change needed.

Contract: c8b996bbb77b9573

## Scrum and Kanban report activity

Board summaries include activity rows scoped to the viewer and board filter. The dashboard groups completed work by sprint on Scrum boards and by work type on Kanban boards. Activity does not measure agent delegation.

Contract: 62a0d5925f31abdd

## 0.21.0 (BE-18, email notifications)

Additive: two admin endpoints. Email itself has no API surface for users: no preferences and no space notification settings.

- `GET /settings/email` (site admins): `enabled`, `host`, `port`, `from`, `batchDelaySeconds`, `events` (today `["assigned"]`) and the queue: `waiting` (events inside the batch delay), `pending` (to send or retry), `sent`, `failed`, `lastError`. The password is never returned.
- `POST /settings/email/test` (site admins) with `{ "to" }`: sends one message now, outside the queue. Always 200 with `{ sent, error }`: a refusing or unreachable SMTP server, a bad address, or email being off are answered in `error`, not as a failure of the request.

Behaviour: when `MAIL_HOST` is set, assigning a work item to someone else queues an email to the new assignee (creation, edit and bulk edit alike). A burst to one person within the batch delay goes out as one email; items handed on, deleted, archived or hidden by then are left out. Nobody is emailed about their own action; people with no usable address and deactivated people are skipped. Sending happens in a runner in the API process with retries and backoff, from a queue in the database (migration 0018), so it never slows a request and survives restarts. Settings, the test inbox (Mailpit) and the seed note are in `docs/RUN.md`.

Contract: cfd2679a6e18c319

## 0.20.0 (QA-6 Gate 3 items)

- **Validation messages name the allowed values** (DEF-027). Every enumerated field now says `{field} must be one of: a, b, c` (it used to end after the colon). Example: `GET /boards/{id}/reports/pie-chart?by=type` answers 400 with "by must be one of: status, statusCategory, assignee, reporter, priority, workType, component, fixVersion, label, resolution, epic, customField". The status code and error shape are unchanged.
- **An empty `search=` means no search** (DEF-029) on every list that takes one (dashboards, saved filters, spaces, groups, users, workflows, custom fields), instead of 400.
- **Burndown and burnup: `unestimated`** (marked: response grows). `{ count, keys }`: the work items in the sprint (now, or at completion) that have no value for the board's estimation statistic and count as 0, for the banner "{n} work items have no {statistic} and count as 0" (DEF-026). Always 0 for issue count. Sub-tasks have no story points of their own, so on a story points board they count here.
- Seed (not a contract change): sprint work has story points, with a few items left unestimated; the sprints sit where the active one always has working days behind it (see `docs/RUN.md`).

Contract: 78c1819a8548b7e3

## 0.19.0 (fixes found by FE-15 and FE-16)

- **Dashboards list 500 fixed.** `GET /dashboards?scope=shared&sort=recent` failed (a constant in ORDER BY). Every combination of `scope` (mine, shared), `sort` (name, recent) and `search` now answers 200; a test covers all of them.
- **`SpaceSummaryDto.workload` has its own type** (marked: a schema rename). Its items are `SummaryWorkloadDto` (`assignee`, `count`), no longer the name `WorkloadDto`, which belongs to the Workload report (`rows`). Clients that cast one to the other can drop the cast. `GET /spaces/{key}/summary` is otherwise unchanged.
- **Cumulative flow drill-through.** New `GET /boards/{id}/reports/cumulative-flow/items?date&columnId`: the work items in one band (a day and a column of the report), `count` equal to the band's count, `keys` up to 500 oldest first, `truncated`. It is separate from the report because keys for every band of every day cost seconds at 100,000 work items and make a large response.
- **Pie chart order** (marked: order of `segments` changes). Slices come in the natural order of the field, not by size (general-reports.md 7): statuses in the board's column order (by category then id for a filter source), priorities and resolutions in their configured order, custom select fields in option order, everything else A to Z. The no-value slice comes last and is named by the field: "Unassigned", "No priority", "No component", "No fix version", "No labels", "No resolution", "No epic", "No {custom field}" (it was "None" or "Unresolved"). The Pie chart gadget shows the first seven in that order, then Other.

Contract: ee8ee988e5e0b8bf

## 0.18.0 (BE-17, dashboards and gadgets; report additions and rules)

For FE-16 (dashboards) and FE-15 (reports). Additive; four figures change meaning, marked below. The rules the designer marked with a dagger are written down in `docs/api/reports-rules.md`.

Dashboards (RP-04, P-69, P-72, P-73). Personal, several per person, shared view-only with one space or one group (no Everyone). A dashboard you cannot see is 404; one you can see but not change is 403 `DASHBOARD_VIEW_ONLY`. Site admins see no one else's dashboards, whether or not they are shared.
- `GET /gadgets`: the catalogue of the six first gadgets (Filter results, Assigned to me, Sprint burndown, Created vs resolved, Pie chart, Recent activity) with each one's settings, and `maxGadgets` (20).
- `GET /dashboards?scope=mine|shared&sort=name|recent&search`, `POST /dashboards`, `GET`, `PATCH`, `DELETE /dashboards/{id}`: name 1 to 80 and unique among yours ignoring case (409 `NAME_TAKEN`), description, layout (`one`, `two_equal`, `two_wide_left`, `two_wide_right`, `three`). The first dashboard is not made the default. `GET` also counts as viewing (for "by last viewed"). A layout with fewer columns folds the gadgets of the removed columns into the last, in order.
- `PUT /dashboards/{id}/default` and `GET /me/default-dashboard`: the owner marks one of their own as the default, one at a time; For you reads it (`dashboard` is null when none).
- `PUT /dashboards/{id}/sharing`: private, one space you belong to, or one group. Deleting a group makes dashboards shared with it private to their owners.
- `POST /dashboards/{id}/copy`: anyone who can see a dashboard copies it into their own, private and not the default.
- `POST /dashboards/{id}/gadgets` (placed at the top of the column with the fewest gadgets; settings may be partial, then `configured` is false), `PATCH` and `DELETE /dashboards/{id}/gadgets/{gadgetId}`, `PUT /dashboards/{id}/layout` (layout and every gadget's column and position together). `expectedUpdatedAt` on PATCH and layout gives 409 `DASHBOARD_CHANGED`. 409 `TOO_MANY_GADGETS` beyond 20.
- `GET /dashboards/{id}/gadgets/{gadgetId}/data`: the gadget's data for the viewer, by the viewer's permissions and identity. `status` is `ok`, `needs_setup` or `unavailable` (the filter, board or sprint was deleted or cannot be seen: one answer for both, P-14). Exactly one of `filterResults`, `assigned`, `burndown`, `createdVsResolved`, `pie`, `activity` is present. Created vs resolved and Pie chart take a board or a saved filter as the source (a filter source has no segment queries and no full report).

Reports meta (marked: response grows). Every report's `meta` gains `boardName`, `boardItemsOnly`, `lastColumnNotFinal`, `lastColumnNonFinalStatuses` (for the information banner when the board's last column holds a status that is not final, P-70) and `hiddenByBoardFilter` (version reports: how many of the version's items the board's filter leaves out).

Reports, changed meaning (marked)
- `addedEstimate` and `removedEstimate` of the burndown, burnup, epic and release points now include increases and decreases to the estimate of work that stayed (P-75), so start + added - removed - done = remaining.
- `cycleMinutes` of the control chart now starts when a work item first left the board's first column (it was: first entered an In progress status). Items that went straight to a final status have 0.
- Created vs resolved `resolved` and `resolvedKeys` count each entry into a final status, so reopened work counts again.

Reports, added
- Epic and release burndown: `sprints[]` (the state at the end of each sprint the work had, last 10) and `forecast` (`sprintsNeeded`, `averageDonePerSprint`, `sprintsUsed`, `remainingColumns`, and for an unreleased version `date`). Version report: `forecastDate`.
- `GET /boards/{id}/reports/workload?sprintId`: limit to the open work in one sprint (Scrum boards).

Seed: four demo dashboards; the history is spread over the weeks it belongs to; the weekend behaviour is in `docs/RUN.md`.

Contract: a0de6e0a7a6a6e2a

## 0.17.0 (BE-16, reports data API)

For FE-15 (Reports tab) and, later, BE-17 gadgets. Additive: no existing endpoint or field changes. All routes are `GET /boards/{id}/reports...`, readable by anyone who can browse the space, counting only items the board's filter and the viewer's permissions allow (P-14, P-71). The board's estimation statistic (SC-20) is the unit (`meta.unit`: items, points or minutes). "Done" is a final status (P-70). Days are the viewer's local days (`meta.timeZone`). Every figure carries item keys for drill-through (RP-05); key lists are cut at 500 with `truncated`, and pie segments also carry a ready `query` for the search page.

Every report starts with `meta: { boardId, statistic, unit, timeZone, generatedAt, warnings }`. `warnings` is empty when every figure is exact. It names anything the history could not answer (for example status changes recorded before ids were kept whose status was later renamed), never approximates silently.

RP-01
- `GET /boards/{id}/reports`: which reports the board offers (Scrum boards: Scrum and general; Kanban boards: general only, P-71), item, open and done counts, completed sprint count, the active sprint.

RP-02, Scrum boards only (409 `NOT_A_SCRUM_BOARD` otherwise; 409 `SPRINT_NOT_STARTED` for a future sprint)
- `GET .../completed-sprints?limit` (SC-17): closed sprints, newest first, with committed, completed and not completed counts.
- `GET .../burndown?sprintId`: one point per calendar day from the start date to the later of the end date and the completion day: scope, completed, remaining at the end of the day, `addedEstimate` and `removedEstimate` (scope changes, P-71), item keys, and an ideal line that falls only on the board's working days (SC-21, non-working dates included). Days after now or completion are `actual: false` with null figures.
- `GET .../burnup?sprintId`: the same points without the ideal line.
- `GET .../sprint-report?sprintId`: committed (in the sprint when Start was pressed), added after the start, completed, not completed (moved on at completion or still open) and removed, each with totals and the items with their estimate at start and at end.
- `GET .../velocity?limit` : committed and completed estimate of the last closed sprints, oldest first, with the average.
- `GET .../epic-burndown?epicKey&from`: scope and completed work of an epic's children and their sub-tasks over time, replayed from parent history.
- `GET .../release-burndown?versionId&from` and `GET .../version-report?versionId`: the same for the items with a fix version, replayed from fix version history, and the version's done, in progress and to do counts with every item.

RP-03, every board
- `GET .../cumulative-flow`, `.../control-chart`, `.../created-vs-resolved`, `.../average-age`, `.../time-tracking` take `days` (default 30), `from`, `to` (at most 366 days) and, where it makes sense, `groupBy=day|week|month`.
- `GET .../workload`: open work per assignee (remaining time, original time, story points, unestimated), epics left out.
- `GET .../pie-chart?by=status|statusCategory|assignee|reporter|priority|workType|component|fixVersion|label|resolution|epic|customField&customFieldId&scope=all|open`: segments with count, keys and a `query`.

How the figures are made. Sprint membership comes from `sprint_items` (added and removed moments), the sprint's real start moment, status changes, and estimate changes from history. A sub-task is in a sprint while its parent is, from the day it exists (A-06). A done item is one in a final status at that moment, dated by the status change (which is its resolved time, P-20). An item deleted never appears; an archived one leaves a report when it was archived. The control chart and created vs resolved use each item's current resolved time, so an item reopened after resolution is not counted as resolved.

Migration 0016 (history the reports need). `history.old_refs` and `new_refs` now hold the ids behind status, fix version and parent changes, so renaming a status or version no longer breaks old history; existing rows are filled from names. `sprints.started_at` records when a sprint really started (existing sprints from the audit log). Sprint dates are what people typed and can be backdated, so they cannot tell committed work from work added later.

Known limits, so the numbers are not over-read: custom field estimates are replayed by the field's current name, so after renaming the estimate field its earlier changes are not matched and every day uses the current value (no warning can be given, because history cannot say that a name was an earlier name); sub-tasks that change parent mid-sprint are replayed with their current parent; a status or version renamed before this migration cannot be matched in older history.

Contract: d57811826561a112

## 0.16.0 (preferences read, demo seed)

For the frontend's page load: no more 404 in the console.

- `GET /me/preferences/{key}` answers **200** for a key that was never set, with `{ "key": "sidebar", "value": null, "updatedAt": null }`, instead of 404. `PreferenceDto.value` and `updatedAt` are now nullable (marked: clients that typed them as non-null must allow null; `PUT` and the list never return null). Adapt: treat `value === null` as "use the default". `DELETE` is unchanged and still safe to repeat.

Seed (not a contract change): sprint dates are relative to the day you seed (active sprint is the current Monday to Friday, or the coming week on a weekend; closed the week before; future the week after; the hotfix sprint runs from Tuesday to the next Monday). The demo data also has user groups, saved filters (private, space, group and everyone, some starred), attachments, notifications for asha.rao and priya.nair, and a WIP limit near its edge on the Quick requests board. asha.rao is now an Administrator member of PTB.

Contract: 3b8abb06537ec01f

## 0.15.0 (SE-03, WAS and CHANGED)

Additive. Query language only; no new endpoint or field.

- `GET /iql/metadata`: `status`, `resolution`, `priority`, `assignee`, `reporter`, `summary`, `sprint`, `due`, `start` and `storyPoints` now list the operators `WAS`, `WAS NOT`, `WAS IN`, `WAS NOT IN` and `CHANGED`. Other fields refuse them with a positioned 400.
- Syntax: `status WAS "In Progress"`, `status WAS NOT IN (Done, Closed)`, `status CHANGED`, `status CHANGED FROM "To Do" TO Done`. Narrow with `BY user`, `AFTER date`, `BEFORE date`, `ON date` and `DURING (from, to)`; `FROM` and `TO` go with CHANGED only. Dates are dates, relative offsets or functions such as `startOfDay("-7d")`; `ON` means the whole day. People are names, usernames, `currentUser()` or `membersOf()`.
- WAS includes the current value. For WAS, the time words ask whether the value was held at some moment in that time (a value still held counts as held until now); `BY` is the person who set the value. For CHANGED they apply to the moment of the change. Items never changed have held their current value since creation.
- Saved filters can use them like any other condition.

Contract: cd157a23cc198ed8

## 0.14.0 (BE-10 follow-up for FE-9, pickers and card fields)

Additive only; no existing field changes.

- `GET /custom-fields/lookup`: any signed-in person gets `{ items: [{ id, name, type }] }` for the custom fields that apply in spaces they can see (site admins get all), in name order. Use it for search columns and for the card layout and estimate pickers. `GET /custom-fields` stays site-admin only.
- `GET /iql/metadata`: each field gains `id` (the custom field id, null for standard fields) and `customType` (null for standard fields).
- `BoardDisplayDto` (in board data, planning and the Kanban backlog) gains `cardFieldInfo: [{ id, name, type }]` for the `cf:{id}` entries of `cardFields`, and `estimateField: { id, name, type } | null` for the custom estimate field. Card `custom` values stay keyed by field id (`custom.estimate` for the estimate), so a card renders "Name: value" from these.
- `GET /boards/{id}/backlog` (Kanban backlog) gains `display` for the backlog page layout, and its cards now carry `custom` values. The Scrum planning view already returned `display` (backlog layout) and `custom` on every row, sub-task and backlog row; this is now covered by a test.

Contract: 117b0974f56be167

## 0.13.0 (BE-10, custom fields)

For the Fields admin page, the work type field screen, the create and edit forms, the search columns and board cards. One response shape grows (marked).

Definitions (site admins)
- `GET/POST /custom-fields`, `GET/PATCH/DELETE /custom-fields/{id}`. Eleven types: text, paragraph, number, date, datetime, select, multiselect, checkbox, user, url, labels. Names are unique ignoring case and cannot be a standard field name, alias or query keyword (409 `NAME_TAKEN`, 400 for reserved names). The type cannot change after creation.
- Select and multiselect options are an ordered list `{id, name, disabled, itemCount}`; ids are never reused. A disabled option stays on items that hold it but cannot be newly chosen. Removing an option that items hold gives 409 `OPTION_IN_USE` ("In use by n work items. Disable it instead.").
- Deleting a field used as a board estimate gives 409 `FIELD_IN_USE_AS_ESTIMATE` with `details.boards`. Other deletes hide the values.

Contexts and the Fields page
- `GET/POST /custom-fields/{id}/contexts`, `PATCH/DELETE /custom-field-contexts/{id}`: a context is a space plus work types (omit work types for all of them), with an optional default value. Overlap gives 409 `CONTEXT_EXISTS`. New work types join all-types contexts.
- `GET/PUT /spaces/{key}/work-types/{typeId}/custom-fields`: which fields show, which are required and their order (Browse space to read, Administer space to save). A checkbox cannot be required.

Work items (marked: response grows)
- `WorkItemDto.customFields[]` with `fieldId, name, type, value, display, required, options`. Create and `PATCH` accept `customFields: { "<fieldId>": value }`; null clears. Defaults apply on create; required fields give 400 `REQUIRED_FIELD_MISSING` with a field error per field. Values are validated per type, errors name `customFields.<id>`. Clone copies values; move and convert drop values that no longer apply, with history.

Query, search, export, boards
- Query language: custom fields are searchable by name for every type, sortable for text, paragraph, number, date, datetime, select and url; metadata, validation and value suggestions include them.
- `POST /work-items/search` takes `customFieldIds` and rows carry `custom`. CSV export accepts `cf:<id>` columns, and `mode: all` includes every custom field.
- Scrum estimate by a numeric custom field now sums in planning totals. Card layout accepts `cf:<id>` and cards carry `custom`.

Seed: the team fields from WI-03 with placeholder options (P-15, P-23, P-25). Customer and Customer (Single) are both plain select fields. Contexts: Delivery Unit, Customer, Customer (Single), Work Category and AI Usage (Dev) apply to all work types; the Cycle 1 to 3 Pass and Fail counts, Number of Cycles and Total Number of Test Cases apply to Story, Task, Bug, UAT-Bug and PROD-Bug; Severity applies to Bug, UAT-Bug and PROD-Bug.

Hardening (BE-15, no contract change): any route may now answer 429 `RATE_LIMITED` (shared error shape, `Retry-After` header) when `RATE_LIMIT_PER_MINUTE` is set or in production (default 600 per client address). `TRUST_PROXY` and `COOKIE_SECURE` are described in `docs/RUN.md`.

Contract: 345f15bce4939457

## 0.12.0 (BE-14, bulk edit, CSV export, linked pages, column warnings)

For FE-13 (search page, bulk change wizard, export, linked pages) and the configure columns dialog. One response shape grows (marked).

Search page
- `POST /work-items/search` rows are now `SearchRowDto` (marked: a superset of the old row): type, key, summary, space, status, priority, assignee, reporter, resolution, created, updated, resolved, due, start date, labels, components, fix versions, original, remaining and spent minutes, story points, flagged, parent key and open sprint, plus per-row rights `canEdit`, `canAssign`, `canTransition`, `canDelete` so inline edit shows only what will work. Inline edit itself is the existing `PATCH /work-items/{key}` and transitions; archived items never appear.

Bulk edit (WI-11, P-56): only status, assignee, sprint, labels, priority and delete, up to 1,000 work items
- `POST /bulk-edit/preview` (step 3): selection by `keys`, or by `query` or `filterId` for "Select all" (400 `BULK_TOO_MANY` over 1,000). Returns every item as `change` or `skip` with the reason ("No permission to edit.", "Transition not allowed.", "A required field is missing: …", "{name} isn't a member of {space}.", "Not in this sprint's space.", "Already in that status.", and so on). Nothing is written. About 2 s for 1,000 items.
- `POST /bulk-edit` starts the change in the background and answers 202 with the job; `GET /bulk-edit/jobs/{id}` gives "Updating {done} of {total}" and, once finished, the per-item results (`changed`, `skipped` or `failed`, with reasons). The dialog may be closed meanwhile. Permissions are checked again for every item when it is changed, as the caller, so history, notifications and live updates are as for single edits. One running job per person (409 `BULK_BUSY`); only the starter reads a job. About 17 s for 1,000 items.
- Operation fields: `statusId`; `assigneeId` (null unassigns); `sprintId` (null is the backlog; Manage sprints only, P-50; sub-tasks and epics are skipped); `labelMode` add, replace or remove with `labels`; `priorityId`. Delete needs Delete work items.

CSV export (P-57)
- `POST /work-items/export` returns the whole result of a query or filter as CSV, at most 10,000 rows: `X-Export-Total`, `X-Export-Rows` and `X-Export-Truncated` headers say what happened (show the "Only the first 10,000" banner from the search `total` first). `mode: current` with `columns`, or `all`. Durations use the site time settings. Cells that start with `=`, `+`, `-` or `@` are prefixed with an apostrophe, so a spreadsheet cannot run them. File name `{filter name or "search"}-{date}.csv`. About 0.6 s for 10,000 rows.

Linked pages (IN-03)
- `GET`, `POST /work-items/{key}/page-links`, `PATCH`, `DELETE /page-links/{id}`. http and https addresses only; the title falls back to the host; the same page twice (any case or trailing slash) is 409 `LINK_EXISTS`; Edit work items to change; recorded in history as `page_link`.

Column warnings (PO)
- `PUT /boards/{id}/columns` now answers with `warnings` (`ColumnWarningDto`: code, the API's own sentence, column, status, count), and `POST /boards/{id}/columns/preview` gives the same without saving. They never block: `last_column_empty`, `last_column_not_final`, `final_not_in_last`, `items_leave_board`, `sprint_items_leave_board` (items in an active sprint leave the board, stay in the sprint and count as open when it completes) and `last_column_changed` (what counts as complete in a running sprint changes). `BoardDto.warnings` is empty on reads.

Contract: bf2da62f589f0824

## 0.11.0 (BE-9, query language, user groups, saved filters)

For FE-13 (search page, filters, groups admin), FE-7, FE-11 (board filters). One behaviour change is marked.

Query language (SE-03)
- Fields: key, summary, description, text (summary, description, comments, key), comment, type, status, statusCategory, resolution, priority, assignee, reporter, creator, watcher, labels, component, fixVersion, affectedVersion, space, parent, epic, sprint, created, updated, resolved, due, start, storyPoints, originalEstimate, remainingEstimate, timeSpent, flagged, rank (sort only). Aliases such as `issuetype`, `project`, `"story points"` work. Operators: `=` `!=` `~` `!~` `>` `>=` `<` `<=` `IN` `NOT IN` `IS EMPTY` `IS NOT EMPTY` (`= EMPTY` reads as IS EMPTY), joined by `AND`, `OR`, `NOT` and parentheses, then `ORDER BY` one or more fields with `ASC` or `DESC` (priority DESC is highest first; empty values sort last). Functions: `currentUser()`, `membersOf("group")`, `now()`, `startOfDay()`, `endOfDay()`, `startOfWeek()`, `endOfWeek()`, `startOfMonth()`, `endOfMonth()` (each with an optional offset such as `"-1d"`), `openSprints()`. Dates take `2026-10-30`, `2026-10-30 14:00`, `-7d` and the functions, in the caller's time zone; a date without a time means that whole day. Durations read with the site time settings. `WAS` and `CHANGED` are not built.
- `GET /iql/metadata` lists fields (with operators, whether sortable, and whether custom), functions and keywords, so a new custom field appears without a release. `POST /iql/validate` returns `{valid, errors:[{line, column, message, text}]}`, always 200: syntax errors, unknown fields ("Field 'colour' doesn't exist."), operators a field does not allow, and values that do not exist where the caller can see ("Value 'Blocked' doesn't exist for status."). `GET /iql/values?field=&prefix=` gives up to 10 suggestions scoped to the caller's spaces.
- `POST /work-items/search` runs query text or a saved filter (`filterId`) with the caller's own permissions, always: archived items and spaces the caller cannot see are never returned. Returns `total`, a page of items (the For you row shape) and the query that ran. Offset paging (`limit` 1 to 100, `offset`). Bad queries are 400 `INVALID_FILTER` with `Line 1, column 18: expected a value.` Every value is a bound parameter, so query text cannot inject SQL.
- **Behaviour change (FE-7, FE-11):** board filters, swimlane queries, quick filters and colour rules now use this full language instead of the Phase 1 subset. Stored text needs no change. They are validated when saved, including that values exist; a space other than the board's own simply adds nothing, as every board stays limited to its own space.

User groups (U-GRP, P-13)
- `GET /groups` (any signed-in user: names only, for the sharing picker; site admins also get description and member count), and for site admins `POST /groups`, `GET`, `PATCH`, `DELETE /groups/{id}`, `GET /groups/{id}/delete-impact`, `GET`, `POST /groups/{id}/members`, `DELETE /groups/{id}/members/{userId}`. Names are unique ignoring case (409 `NAME_TAKEN`). Deactivated people stay members; anonymised ones are removed (P-29). Deleting a group makes filters shared with it private to their owners (P-58).

Saved filters (SE-04)
- `GET /filters?tab=starred|mine|shared|all` (all for site admins), `POST /filters`, `GET`, `PATCH`, `DELETE /filters/{id}`. Sharing is private, space, group or everyone; a filter the caller cannot see is 404. Names are unique per owner ignoring case. Only the owner or a site admin edits; others save a copy. `boardCount` says how many boards follow it. Deleting is blocked while boards use it: 409 `FILTER_IN_USE` with `details.boards`.
- Stars: `PUT`/`DELETE /me/stars/filter/{id}` now work for filters the caller can see; `GET /me/stars` includes them with `kind: filter` (space fields are null).
- Boards can follow a filter: `savedFilterId` on `POST /spaces/{key}/boards` and `PATCH /boards/{id}`; `BoardDto.savedFilter` names it and `filterQuery` shows its query live. The board keeps its own order. `savedFilterId: null` stops following and keeps the current query.

Board columns create statuses (PO decision, applies to Kanban and Scrum boards)
- `PUT /boards/{id}/columns`: a column without an `id` may carry `createStatus: {category?}` (default `in_progress`; never final). The server creates a status named like the column (or reuses an existing status of that name, ignoring case, unless another column of the submitted layout holds it: 409 `STATUS_NAME_TAKEN`, `fieldErrors[].field` `columns.{i}.name`), and makes it usable in the board's space. Board administrators can do this (`BoardDto.canConfigure`); no site admin is needed. It is one atomic call: if any part of the save fails, no status or workflow is left behind. `createStatus` on an existing column is 400.
- How it stays inside P-41 and P-42: shared workflows are never edited. The first time a status has to be added, each workflow the space's work types use is copied into a workflow the space owns (`WorkflowSummaryDto.ownerSpaceKey`), the space's work types switch to the copy (same statuses and transitions, so items and people notice nothing), and the new status is added to the copy with a move from any status into it; if a copy is not any-to-any it also gets moves out to the statuses nothing else reaches. Later additions edit the space's copy. The seeded default workflow stays locked. Site admins can still open and edit the copy. A workflow a space owns cannot be assigned by another space (`WORKFLOW_NOT_AVAILABLE`).
- Audit: `status.create`, `workflow.copy`, `workflow.status_add` and `board.columns` are recorded against the board administrator.
- `WorkflowSummaryDto.ownerSpaceKey` is new (null for shared workflows).

Other
- `ErrorResponseDto.details` is used by `FILTER_IN_USE`.
- Search is indexed (trigram indexes on key, summary and description text): at 100,000 work items global search answers in about 0.3 s and query searches in 0.2 to 0.5 s on a development machine (`PERF=1 npx vitest run test/perf.test.ts`).

Contract: f8413787e19536d2

## 0.10.0 (BE-7, search, For you, Summary)

Additions only. For FE-1 and FE-8 (search field, For you), FE-7 (Summary tab). Publishes the contracts the For you and search screens were mocked against.

- `GET /search?q=` returns `keyJump` (the item when the text is a key in any case, or an old key, and the caller can see it; otherwise null with no hint, P-14), up to 6 `items` (key, summary and description; recently viewed first, SE-01), 3 `spaces`, 3 `boards` and 3 `people` (active users: name, email, time zone, avatar; nothing else, P-45). Everything is limited to spaces the caller can see; archived items and spaces are left out.
- For the empty query use `GET /me/recent-items`, `/me/recent-spaces` and the new `GET /me/recent-boards`. Opening a board with `GET /boards/{id}` records it.
- For you: `GET /for-you/assigned` (not in a final status, P-34; due date soonest first, undated last, then latest update; paged), `GET /for-you/recent` (up to 50, with `viewedAt`), `GET /for-you/watching` (latest update first; paged). Starred stays `GET /me/stars`. Rows carry type, status with `isFinal` and category, priority, assignee, due date and `updatedAt`.
- Summary tab: `GET /spaces/{key}/summary` (tiles for completed, updated, created in the last 7 x 24 hours and due soon, which leaves out final statuses, P-48; status, priority, work type and workload breakdowns, with the top 10 people and an "Other" fold) and `GET /spaces/{key}/activity` (created, changed and commented, newest first, paged; ask for `limit=10`). Archived items are excluded throughout.

Contract: 12f9138157c38c59

## 0.9.0 (BE-13, time tracking)

Additions only. For FE-12 (time tracking bar, Log work, Work log tab, timesheet, time settings page).

- `GET /settings/time-tracking` (any signed-in user; also `hasStoredTime` for the "Stored times stay the same" notice) and `PUT /settings/time-tracking` (site admins): hours per day (1 to 24, default 8) and days per week (1 to 7, default 5). Every duration the API reads (`originalEstimate`, `remainingEstimate`, `timeSpent`) uses them, so "1d" follows the setting; stored minutes never change. A bare number is hours (P-28).
- Estimates on work items: `remainingEstimate` joins `originalEstimate` on create and `PATCH /work-items/{key}`. With nothing logged yet, a new original also sets remaining; once work is logged, changing the original leaves remaining alone (TT-03). Epics have no estimate (400). Create sets remaining to the original. History gained `remaining_estimate`, `work_log` (kind `duration`, values in minutes).
- `WorkItemDto.rollup` (`originalMinutes`, `remainingMinutes`, `loggedMinutes`) is a separate total over the item and its sub-tasks (TT-07); null for items without sub-tasks and for epics. Do not add it to the item's own numbers.
- Work logs: `GET /work-items/{key}/worklogs` (with `totalMinutes`), `POST /work-items/{key}/worklogs` (Log work), `PATCH` and `DELETE /worklogs/{id}` (your own with Log work, anyone's with Edit all work logs). Logging adds to the item's spent time and cuts remaining by the same, never below zero; editing moves remaining the opposite way; deleting gives the time back. The response carries the item's new `timeSpentMinutes` and `remainingEstimateMinutes`. A zero time or a start in the future is a field error. Edits and deletes are written to history.
- Notification event `work_logged` (Watching) with `minutes` on `NotificationDto` (null for other events).
- My timesheet: `GET /me/timesheet?week=` (Monday to Sunday in the caller's time zone, seven cells per item, day and week totals, capacity in minutes, `canLog` per row) and `GET /me/worklogs?from=&to=&itemKey=` (the logs behind a cell). Quick add is the normal log work call.

Contract: c6fa302bd61ccf2d

## 0.8.0 (BE-12, Scrum board settings)

Additions only. For FE-11 (Active sprints, board settings) and FE-10.

- `GET /boards/{id}/settings` returns every section at once; each section saves by itself with its own PUT: `/settings/swimlanes`, `/quick-filters`, `/card-colors`, `/card-layout`, `/estimation`, `/working-days`, `/admins`. Open to Administer space holders and the board's administrators (SC-18); `BoardDto.canConfigure` says which. Delete board, Create board and Release stay Administer space only. Configure columns (`PUT /boards/{id}/columns`) and `PATCH /boards/{id}` (name, filter) are now open to board administrators too.
- Swimlane, colour and quick-filter queries use the board filter subset and are validated with the position of the mistake, naming the row: 400 `INVALID_FILTER`, `fieldErrors[].field` such as `queries.1.query`. Names are unique on the board; quick filters are limited to 20; a card layout page holds at most 3 extra fields (`labels`, `due_date`, `fix_versions`, `components`, `story_points`, `reporter`).
- The client never evaluates queries. Each card in `GET /boards/{id}/data` and each backlog or sprint row carries `swimlane` (index into `display.swimlaneNames`, null is "Everything else"), `colorRule` (index into `display.colorRules`) and `quickFilters` (indexes into `display.quickFilters`). Cards also carry `reporter`, `components` and `fixVersions` for the card layout.
- Both `GET /boards/{id}/data` and `GET /boards/{id}/planning` gained `display`: swimlane base, lane names, colour mode and rules, quick filters, the extra fields for that page, the estimation statistic and `timeTracking`.
- `canManageSprints` is on `GET /boards/{id}/data` and `GET /boards/{id}/planning` (`canManage` there is the same value): Manage sprints in the board's space, for Start, Complete and the sprint menu.
- `POST /boards/{id}/settings/filter-impact` counts active-sprint items that would leave the board under a new filter ("{n} work items in the active sprint no longer match this filter and will leave the board").
- Estimation (SC-20, Scrum only): the statistic changes sprint totals and nothing stored. `custom_field` needs a numeric custom field, which arrives with custom fields (400 until one exists). Kanban boards refuse estimation, working days and swimlane settings (KB-07).
- Working days (SC-21): ISO weekdays 1 to 7 (at least one) and named non-working dates; sprint end presets use both (P-49).
- Colour names are free tokens (`^[a-z][a-zA-Z0-9-]*$`, up to 20 characters); the design palette lives in the client.
- Fixed: date-array columns now come back as `YYYY-MM-DD` strings.

Contract: e63115b9a06092be

## 0.7.1 (clarification)

No behaviour change. Migration mappings (`StatusMappingDto`): the server expects exactly one mapping per row the impact returned, that is, per status and work type. A work type belongs to one space, so `workTypeId` already identifies the space and there is no space field. Send each row's own `itemCount`; do not add counts together across work types or spaces. A missing row, an extra mapping or a different count gives 409 `MIGRATION_COUNTS_CHANGED` (a missing row without any mapping at all gives `MIGRATION_REQUIRED`).

Contract: f87efed97bbfb7c9

## 0.7.0 (BE-11, Scrum)

Additions only; nothing breaks. For FE-10 (Scrum backlog and sprint dialogs) and FE-11 (Active sprints).

- `POST /spaces` accepts `template: scrum`: the first board is a Scrum board. `POST /spaces/{key}/boards` creates Scrum boards too (P-03). A new Scrum board's estimation statistic is original time estimate (P-52).
- Added `GET /boards/{id}/planning` (the Backlog tab): active sprints in start order, then future sprints in order, each with dates, goal, owner board, `fromOtherBoard`, totals by status category in the board's estimation statistic (minutes, points or counts, sub-tasks included), assignees and rows; then the first page of the backlog. Rows are level-0 items with their sub-tasks nested; epics never appear (A-06). `GET /boards/{id}/planning/backlog` pages the backlog. 409 `NOT_A_SCRUM_BOARD` on a Kanban board.
- Sprints: `POST /boards/{id}/sprints` (named "KEY Sprint n", A-11), `GET /boards/{id}/sprints?state=` (closed ones too, SC-17), `GET`, `PATCH`, `DELETE /sprints/{id}` (future only; items return to the backlog), `POST /sprints/{id}/position` (top or bottom), `POST /sprints/{id}/share` and `DELETE /sprints/{id}/share/{boardId}` (SC-07).
- `GET /boards/{id}/sprint-end?start=&weeks=` gives the preset end date: the last working day of the n-th week by the board's working days (P-49).
- `POST /sprints/{id}/start` (dates required; 409 `SPRINT_ALREADY_ACTIVE` when parallel sprints are off), `GET /sprints/{id}/complete-preview` and `POST /sprints/{id}/complete` with `destination` backlog, a sprint, or a new sprint (SC-15). Only items in the completing board's last column count as complete; open items move with their sub-tasks (P-09). An open sub-task whose parent is in the last column blocks completion: 409 `SPRINT_HAS_OPEN_SUBTASKS`, with the list in `details.subtasks` (P-19). Finished items stay in the closed sprint (SC-17). On a shared sprint, name the completing board with `boardId`; only its items move. Start and Complete need Manage sprints on the owner board or any sharing board; everything else only on the owner (P-51).
- `POST /boards/{id}/sprint-items` moves level-0 items between sprints and the backlog (`sprintId` null), optionally to the top or bottom. Manage sprints only (P-50); reordering inside a list stays `POST /work-items/{key}/rank` with Edit work items. 409 `MOVE_PARENT_INSTEAD`, `EPIC_NOT_PLANNABLE`, `SPRINT_STATE`.
- `GET /boards/{id}/data` on a Scrum board shows the items of one active sprint (`sprintId`, default the first started), sub-tasks as cards. The response gained `sprint` and `activeSprints` (null and empty on Kanban).
- `WorkItemDto.sprint` is the open sprint the item is in (a sub-task shows its parent's).
- `PUT /settings/parallel-sprints` (site admins): on by default (A-12).
- `ErrorResponseDto.details` is an optional free-form object on a few errors.
- Added error codes: `NOT_A_SCRUM_BOARD`, `SPRINT_STATE`, `SPRINT_ALREADY_ACTIVE`, `SPRINT_HAS_OPEN_SUBTASKS`, `EPIC_NOT_PLANNABLE`.

Contract: 3a0d5d13f0614be3

## 0.6.0 (BE-6, with PO decisions P-53, P-54 and server-side sanitising)

Additions, and one behaviour change marked below. For FE-5 (assignee picker), FE-6, FE-7 (Kanban board, backlog, release, board admin, configure columns).

Rich text and mentions
- Description and comment HTML is now sanitised on the server (P-12): scripts, event handlers, styles, iframes and `javascript:` links are removed; links get `rel="noopener noreferrer nofollow"`; images keep `http(s)` sources and our own `/api/v1/attachments/{id}/content` paths. Sanitise on render too.
- Added `descriptionMentionedUserIds` to create and edit of a work item (P-54). Each mentioned person gets a Direct `mentioned` notification (no `commentId`); on edit only people newly mentioned.
- **Behaviour change (FE-5):** an assignee must be an active member of the space, that is, have a role in it (P-53). `assigneeId` for anyone else is 400, code `USER_NOT_ASSIGNABLE`. The default assignee (space lead, component lead), Clone, Move and the "assign to reporter" post-function skip or clear an assignee who is not a member. Use `GET /user-lookup?spaceKey=` for the picker, which already lists members only.

Boards (P-03, P-37, P-47)
- Added `POST /spaces/{spaceKey}/boards` (Kanban or Scrum; three default columns), `GET`, `PATCH`, `DELETE /boards/{id}` (soft delete, no restore; 409 `LAST_BOARD`, `BOARD_HAS_ACTIVE_SPRINT`). Board names are unique per space (409 `BOARD_NAME_TAKEN`).
- Board filters are the Phase 1 subset of the query language: space, type, status, assignee, labels, joined with AND, then `ORDER BY Rank`. A bad filter is 400 `INVALID_FILTER` with `Line 1, column 18: expected a value.` in `fieldErrors`. Every board is limited to its own space. The full language replaces it later with no data change.
- Added `PUT /boards/{id}/columns` (the whole layout: names, statuses, WIP min and max; simplified mode allows one status per column; `expectedUpdatedAt` gives 409 `BOARD_CHANGED`). `GET /boards/{id}` returns columns with their statuses and item counts, and the hidden statuses (WF-07).
- Added `GET /boards/{id}/data`: columns with cards in rank order, counts for WIP limits, `hiddenStatusItemCount` for Administer space holders. Kanban boards hide final items resolved more than `doneHideDays` ago (P-20) and released last-column items. At most 500 cards per column (`truncated`).
- Added `GET /boards/{id}/backlog` (Kanban backlog, KB-04) and `PATCH /boards/{id}` settings `kanbanBacklog` and `doneHideDays` (1 to 365).
- Added `POST /work-items/{key}/rank` (`afterKey`, `beforeKey`): drag ranking. Needs Edit work items only (P-50).
- Added `GET /boards/{id}/release-preview` and `POST /boards/{id}/release` (KB-06). Administer space only (P-46). Every item in the last column gets the version as fix version; the version is marked released. 409 `NOTHING_TO_RELEASE`, `NAME_TAKEN`.
- Added error codes: `INVALID_FILTER`, `BOARD_NAME_TAKEN`, `BOARD_CHANGED`, `LAST_BOARD`, `BOARD_HAS_ACTIVE_SPRINT`, `BACKLOG_NEEDS_TWO_COLUMNS`, `BACKLOG_DISABLED`, `COLUMN_HOLDS_SEVERAL_STATUSES`, `NOT_A_KANBAN_BOARD`, `NOTHING_TO_RELEASE`.

Live updates (N-LIVE)
- Added `GET /spaces/{key}/events`, server-sent events. Event `changed` carries `{itemKeys, boardIds, at}` within a second of any write in the space; `heartbeat` every 25 s. Open with `EventSource`; reload the board, backlog or item when it fires (debounce). A refusal is an ordinary JSON error before the stream starts.

Contract: ccbec1bec7f9bbd7

## 0.5.0 (BE-5)

Additions only; nothing breaks. For FE-6 (comments, attachments, links, activity, notification panel, avatar upload), FE-1 and FE-8 (bell, For you).

- Comments: `GET`, `POST /work-items/{key}/comments`; `PATCH`, `DELETE /comments/{id}`. Body is HTML. `mentionedUserIds` says whom the body mentions (the server does not parse HTML); each gets a Direct notification, and only people newly mentioned on an edit. `canEdit` and `canDelete` are per comment (author; Administrators may delete, A-10). Archived items refuse comments (`ITEM_ARCHIVED`).
- Attachments: `GET`, `POST /work-items/{key}/attachments` (multipart, part `file`, one file per request), `GET /attachments/{id}/content`, `DELETE /attachments/{id}`. Over 10 MB is 413, code `PAYLOAD_TOO_LARGE`; an empty file is 400. `contentUrl` works as an image source; add `?inline=true` for PNG, JPEG, GIF and WebP. Every other type, SVG and HTML included, is always a download.
- Avatar (P-32): `POST /me/avatar` (multipart, part `file`; JPEG, PNG or WebP up to 2 MB; the type is read from the bytes), `DELETE /me/avatar`, `GET /avatars/{id}`. `UserDto.avatarUrl` and `UserSummaryDto.avatarUrl` then point at it, with a changing `?v=`. Over 2 MB is 413. `PATCH /me` with `avatarUrl` still works and replaces an uploaded photo.
- Links: `GET`, `POST /work-items/{key}/links`, `DELETE /work-items/{key}/links/{linkId}`. Seven wordings (`LinkWording`); the other item reads the inverse. Items the caller cannot see are left out of the list. Error `LINK_EXISTS`.
- Watchers: `GET`, `POST /work-items/{key}/watchers` (no body means watch), `DELETE /work-items/{key}/watchers/{userId}`. The creator and anyone who comments or comments through a move become watchers on their own; the assignee does not (P-36).
- Notifications (NT-01): `GET /notifications?tab=direct|watching`, `GET /notifications/unread-counts` (poll no more than every 30 s), `POST /notifications/{id}/read`, `POST /notifications/read-all` (both tabs). Events: Direct `mentioned`, `assigned`; Watching `commented`, `status_changed`, `assignee_changed`, `unassigned`, `updated`. Nobody is told of their own action and no event appears on both tabs. Rows about items the person can no longer see are left out of lists and counts (P-14). Mentions in a description are not notified yet.
- Stars and recents: `GET /me/stars`, `PUT`, `DELETE /me/stars/{kind}/{id}` (space and board; filter answers 400 `STAR_KIND_UNAVAILABLE` until Phase 2), `GET /me/recent-items` (up to 50), `GET /me/recent-spaces` (up to 20). `GET /work-items/{key}` records the item and `GET /spaces/{key}` records the space as viewed.
- History gained the fields `attachment` and `link` (text values; `link` reads like "blocks PTB-2").
- Added error codes: `LINK_EXISTS`, `PAYLOAD_TOO_LARGE`, `STAR_KIND_UNAVAILABLE`.

Contract: 72ff4e631496b6e9

## 0.4.0 (BE-4)

Additions only; nothing breaks. For FE-5 (work item view, create dialog). The `info.version` in openapi.yaml was still 0.2.0 and is now 0.4.0 to match this log.

- Added `POST /api/v1/spaces/{spaceKey}/work-items` (create) and `GET`, `PATCH`, `DELETE /api/v1/work-items/{key}`. `WorkItemDto` carries everything the view shows, `permissions` (edit, assign, transition, delete, create, comment, administer) for hiding controls, `childProgress` ("{done} of {total} done", counted by status category, P-07), `watching` and `watcherCount`.
- Keys (WI-02): `PTB-n`, numbers never reused. `GET /work-items/{old key}` returns the item under its current key with `movedFrom` set, for the redirect and the "{old} moved to {new}" banner. Keys are matched ignoring case.
- Edit sends only changed fields; `null` clears an optional field. `labels`, `componentIds`, `fixVersionIds`, `affectsVersionIds` replace the whole list. `originalEstimate` is duration text (2w 4d 6h 45m; a bare number is hours, P-28), returned as `originalEstimateMinutes`. Status changes use `/work-items/{key}/transitions`; resolution cannot be written (P-07, P-21). Required fields set on the work type's screen are enforced on create and when clearing a value.
- Added `GET /work-items/{key}/children` (rank order, paged, with `progress`), `GET /work-items/{key}/history` (newest first by default; `kind` says how to show each value; creation is the first entry; user values arrive as display names, "Former user" after anonymising, P-38).
- Added item menu actions: `POST /work-items/{key}/clone`, `/move`, `/convert`, `/archive`, `/restore`, `GET /work-items/{key}/delete-impact`. Delete is soft, takes sub-tasks along, and detaches an epic's children. Archive and restore need Delete work items (P-43); an archived item still opens (`archived: true`) and refuses edits with `ITEM_ARCHIVED`.
- Move: a new space gives a new key; sub-tasks move along; components, versions and the parent link do not follow; priority maps by name. Same space with another type of the same level changes the type only.
- Added error codes: `INVALID_HIERARCHY` (WI-01), `REQUIRED_FIELD_MISSING`, `INVALID_DURATION` (now also used by item fields), `STATUS_REQUIRED`, `MOVE_PARENT_INSTEAD`, `HAS_SUBTASKS`, `ITEM_NOT_ARCHIVED`, `NO_SUBTASK_TYPE`, `WORK_TYPE_GONE`.
- The creator becomes a watcher on create and clone (P-36). Watch and unwatch endpoints arrive with BE-5.

Contract: c003f22621417f7c

## 0.3.0 (BE-1R, BE-2, BE-3)

Mostly additions. Breaking changes are marked. For FE-1 to FE-4.

BE-1R
- **Breaking (FE-1):** `UserDto.username` and `email` can be null, and `UserDto.displayName` is "Former user", for a deleted user (P-29, P-38). `DELETE /api/v1/users/{id}` now anonymises the row and frees the username and email for reuse.
- **Breaking (FE-1):** `UserDto.passwordChangeRequired` is `null`, `new_account` or `reset` (P-30). While set, every call except `GET/PATCH /me`, `POST /me/password` and sign-out answers 403, code `PASSWORD_CHANGE_REQUIRED`; the client sends the user to the new-password page.
- `POST /api/v1/me/password` is the set-new-password endpoint: while `passwordChangeRequired` is set, `currentPassword` is not needed. Added error code `SAME_PASSWORD`.
- Email, employee ID and capacity are editable by site admins only (P-31); `PATCH /me` ignores them.
- Added `GET /api/v1/user-lookup` for any signed-in user (pickers): active people, no email.
- Added `GET /api/v1/me/preferences`, and `GET`, `PUT`, `DELETE /api/v1/me/preferences/{key}` (server-side preferences, per user).

BE-2
- Added spaces: `/api/v1/spaces` (list, create, filter options), `/spaces/{key}` (get, patch, archive, unarchive, delete, trash restore, settings summary), and per space: roles, members, permissions, priorities (with order), work types (with remove impact, fields), versions, components. `GET /api/v1/role-names`.
- Added error codes: `SPACE_KEY_TAKEN`, `SPACE_KEY_LOCKED`, `SPACE_ARCHIVED`, `NAME_TAKEN`, `ROLE_IN_USE`, `ROLE_PROTECTED`, `LAST_SPACE_ADMIN`, `LAST_PRIORITY`, `PRIORITY_IN_USE`, `PRIORITY_IS_DEFAULT`, `LAST_WORK_TYPE`, `WORK_TYPE_IN_USE`, `WORK_TYPE_PROTECTED`, `USER_NOT_ASSIGNABLE`.

BE-3
- Added `/api/v1/statuses` (with usage), `/api/v1/resolutions`. The final flag defaults off (P-21, P-24); a final status must be in the done category (`FINAL_STATUS_CATEGORY`). Seeded: To Do, In Progress, Done (only Done final) and a locked, published default workflow where any status moves to any other (P-22).
- Added `/api/v1/workflows` (list, create, get, copy, patch, delete), shared draft (`PUT/DELETE /{id}/draft`, `POST /{id}/draft/impact`), `POST /{id}/publish`; assign a workflow to a work type with `PUT /spaces/{key}/work-types/{id}/workflow` and its `/impact` (migration mapping); `GET /work-items/{key}/transitions`.
- Added error codes: `STATUS_IN_USE`, `WORKFLOW_INVALID`, `WORKFLOW_IN_USE`, `WORKFLOW_LOCKED`, `WORKFLOW_CHANGED`, `WORKFLOW_NOT_AVAILABLE`, `NO_DRAFT`, `MIGRATION_REQUIRED`, `MIGRATION_COUNTS_CHANGED`, `TRANSITION_NOT_ALLOWED`, `TRANSITION_CONDITION_FAILED`, `TRANSITION_VALIDATION_FAILED`, `ITEM_ARCHIVED`.

Contract: abd71bb33155873b

## 0.2.0 (BE-1)

Additions only; nothing breaks. For FE-1 and FE-2.

- Added `POST /api/v1/auth/sign-in` (public): takes `identifier` (username or email) and `password`, sets the session cookie, returns `UserDto`. Every failure is the same 401, code `INVALID_CREDENTIALS`. 429, code `TOO_MANY_ATTEMPTS`, after repeated failures.
- Added `POST /api/v1/auth/sign-out` (public, safe to repeat): 204.
- Added `GET` and `PATCH /api/v1/me`, and `POST /api/v1/me/password`. A wrong current password is 400, code `WRONG_PASSWORD`, not 401, so the client must not treat it as signed out.
- Added, for site admins: `GET` and `POST /api/v1/users`; `GET`, `PATCH` and `DELETE /api/v1/users/{id}`; `POST /api/v1/users/{id}/password`, `/deactivate` and `/reactivate`.
- Added `UserDto`, `UserListDto`, `SiteRole` and the request DTOs. `initials` comes from the server; show it when `avatarUrl` is null.
- Added error codes: `USERNAME_TAKEN` and `EMAIL_TAKEN` (409, with the field in `fieldErrors`), `LAST_ADMIN` (409), `INVALID_CURSOR` (400).
- Added 429 to the documented error responses.
- A session ends after 8 hours with no request. Any call may then answer 401, and the client should send the user to sign-in.
- All API responses now carry `Cache-Control: no-store`.

Contract: 394609747a352780

## 0.1.0 (BE-0)

First contract. Nothing to break.

- Added conventions, in the document's description: error shape, cursor pagination, timestamps, date-only values, durations.
- Added `ErrorResponseDto` and `PageInfoDto`.
- Added session cookie security scheme. Operations need it unless they declare `security: []`.
- Added `GET /api/v1/health` (public).
- Added `GET /api/v1/settings/public` (public): returns `productName` for the top bar, tab title and sign-in page (BR-01).
- Added `PUT /api/v1/settings/product-name` (site admins). Sign-in arrives in BE-1, so until then this always answers 401 outside tests.

Contract: 85ec7e157a4a54ea
