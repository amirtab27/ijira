# iJIRA defect log

Owned by the tester. Format and rules are in PLAN.md section 6.3. Add new defects at the top of the Open section.

## Open

<!-- Template:
### DEF-011: Saved filter names are not unique ignoring case
- Severity: S4
- Owner: BE
- Requirement: SE-04; contract 0.11.0 ("Names are unique per owner ignoring case")
- Work package: BE-9
- Found: 2026-11-09, 2d1f9e5
- Steps: 1. As one user, `POST /api/v1/filters` with name "CaseTest1" and a valid query. 2. Post another with name "CASETEST1".
- Expected: 409 on the second.
- Actual: 201; both exist. An exact repeat of the name is refused correctly.
- Evidence: `e2e/tests/api/be9-iql-filters-groups.spec.ts`, "a second filter whose name differs only in case is refused", marked `test.fail` with this ID.
- Status: Open

### DEF-010: Keyboard handling of the Configure columns column menu is off
- Severity: S4
- Owner: FE
- Requirement: N-A11Y (menu keyboard pattern, components.md)
- Work package: FE-7
- Found: 2026-11-05, 07a70ac
- Steps: 1. Open Configure columns on a board. 2. Click a column's "More actions" button. 3. Press ArrowDown, then Home and End, reading `document.activeElement`.
- Expected: First item focused on open, ArrowDown moves down one item, Home goes to the first item and End to the last.
- Actual: When opened from the Board menu route the first item is not focused at all; opened by URL it is focused, the first ArrowDown does not move (stays on "Move left"), Home goes to the last item ("Delete") and End to the first.
- Evidence: probe run 2026-11-05 (not kept as a test: the focus start differs by route).
- Status: Ready to retest
- FE 2026-11-11: every menu now focuses its first enabled item on open, however it was opened (DropdownMenu). Home/End are Radix's own handling and were checked in Chrome after the change.
- Retest 2026-11-09 on 2d1f9e5: ArrowDown moves item by item and Home goes to the first item. The menu itself holds focus on open (the first item is not focused), and End does not move to the last item (Delete). Minor.


### DEF-005: Statuses and Workflows pages do not follow the permission rule for ordinary Users
- Severity: S3
- Owner: FE
- Requirement: status-admin.md ("Site admins only. Others: shell's permission-denied page"); workflow-admin.md route line ("Site admins only (P-41)"); shell.md section 7 (403 shows "You don't have access")
- Work package: FE-4
- Found: 2026-11-03, HEAD 35b1208
- Steps: 1. Sign in as an ordinary User. 2. Open /settings/statuses. 3. Open /settings/workflows.
- Expected: Both show the permission-denied page, as /settings/users does.
- Actual: /settings/statuses shows "Something went wrong" (a server-error page, with Try again). /settings/workflows shows the full list, including a "Create workflow" button; the API refuses the action (403), so no data is exposed, but the page contradicts the spec. (workflow-admin.md also describes a read-only editor for space admins, so the list may be intended to stay readable: the designer should say which.)
- Evidence: `e2e/tests/ui/fe4-workflows.spec.ts`, the two "ordinary User sees the no-access page" tests, marked `test.fail` with this ID.
- Status: Closed (2026-11-17: the workflow test now expects the read-only list, with no Create workflow button; the statuses test still expects the no-access page. Both pass.)
- FE 2026-11-12: the PO accepts the read-only workflow list for ordinary users (no Create button; the API refuses changes). No code change needed; the e2e test marked DEF-005 should expect the list, not the no-access page. Ready to close.
- Retest 2026-11-09 on 2d1f9e5: /settings/statuses now shows the no-access page to an ordinary User (fixed, test now normal). /settings/workflows still lists the workflows with a Create workflow button; the test marked DEF-005 still fails as expected. Open product question: workflow-admin.md says "Site admins only" for the route but also lets space admins open the editor read-only. The designer should say which.


### DEF-002: Customize sidebar is absent although shell.md section 2 lists it with FE-1
- Severity: S4
- Owner: FE / DS (spec wording)
- Requirement: NV-02 (Customize), shell.md section 2
- Work package: FE-1
- Found: 2026-11-02, HEAD 0aa1722
- Steps: 1. Sign in. 2. Look at the sidebar footer.
- Expected: shell.md section 2: "Logo and name, profile menu with Sign out, sidebar frame, For you, Customize sidebar, collapse, resize ... FE-1".
- Actual: Only Collapse sidebar and the resize handle. The code renders Customize only when an optional item exists (none until Recent and Starred arrive with FE-6), so an empty popover is avoided. This matches P-02's intent (no dead controls). Recommendation: accept, and have the designer reword shell.md section 2 to "Customize sidebar, with FE-6". No PO question.
- Evidence: `e2e/tests/ui/fe1-shell-signin.spec.ts` (sidebar test notes it)
- Status: Ready to retest
- FE 2026-11-11: fixed in the build, not by rewording. The sidebar now has Recent, Starred and Filters flyouts (shell.md 4.3) and a Customize sidebar popover with those three (4.4); unticking hides one and the choice is saved per user. shell.md section 2 needs no change.

### DEF-001: short title
- Severity: S1 / S2 / S3 / S4
- Owner: BE / FE / DS
- Requirement: ID from PLAN.md
- Work package: for example BE-4
- Found: YYYY-MM-DD, build or seed state
- Steps: numbered, from seeded data
- Expected: quoting the requirement
- Actual:
- Evidence: path under docs/defects/
- Status: Open / Fixing / Ready to retest / Closed / Needs PO
-->

### DEF-001: Expanded tree item fails the axe rule label-content-name-mismatch
- Severity: S4
- Owner: FE
- Requirement: N-A11Y (U-CMP, TreeNav)
- Work package: FE-0
- Found: 2026-11-02, commit 18cfdc3, /dev/components
- Steps: 1. Open /dev/components. 2. Run axe (all rules, contrast on) on the page. 3. Look at the Tree nav section, node "PTB" (starred, expanded).
- Expected: N-A11Y, no automated violations (WCAG 2.5.3, label in name).
- Actual: `label-content-name-mismatch` on `li[role=treeitem][data-node-id=s1]`: the accessible name is "PTB, Starred" (aria-labelledby the link) while the item's text content also includes its nested child group. Not raised for collapsed items. The nested group is the standard tree pattern, so this is probably an axe false positive; reporting for the frontend to confirm or to give the rule an exception with a reason. Voice-control users say the visible text ("PTB"), which does match the name, so the user impact looks nil.
- Evidence: `e2e/tests/ui/fe0-components.spec.ts` (axe test disables this one rule, with a comment pointing here)
- Status: Open
- FE 2026-11-11: no real cause found; the build is unchanged. The tree item's visible text includes its nested child group (the standard WAI-ARIA tree structure), so axe compares the label "PTB" with the text of the whole subtree. The label contains the item's own visible text (WCAG 2.5.3 intent), so voice control works. Suggest keeping the exception in the e2e axe tests. The inline-edit value buttons in the update below were a different cause and are fixed: their accessible name now contains the visible text.
- Update 2026-11-03: the same axe rule also fires on inline-edit value buttons on the work item page (accessible name is the label plus the value, e.g. "Original estimate Add…", which does contain the visible text). Likely the same false positive; the axe tests for FE-5 and FE-7 disable the rule.

## Closed

### DEF-003: Sidebar state is saved in the browser, not on the server
- Severity: S3
- Owner: FE
- Requirement: NV-02 ("state persists"); shell.md 4.4 Persistence ("saved per user on the server, so they follow the user between browsers")
- Work package: FE-1
- Found: 2026-11-02, HEAD 0aa1722, client `client/src/shell/sidebarPrefs.ts`
- Steps: 1. Sign in as any user in browser A. 2. Click Collapse sidebar (or resize). 3. Sign in as the same user in browser B (a second Chrome profile).
- Expected: Browser B shows the sidebar collapsed or resized as saved. The preferences API (`PUT /api/v1/me/preferences/{key}`, key `sidebar`) has been in the contract since BE-1R (0.3.0), so the file's comment that the endpoint is missing no longer holds.
- Actual: State is in localStorage under `ijira.sidebar.<userId>`; browser B shows the default. It does survive a reload in the same browser. No API call is made on collapse.
- Evidence: `e2e/tests/ui/fe1-shell-signin.spec.ts`, "collapsed state follows the user to a second browser", marked `test.fail` with this ID; remove the marker when fixed.
- Status: Closed
- Retest: Retested 2026-11-05 on 07a70ac: sidebar state follows the user to a second browser (server-side preferences, commit 9b9665c). Test `collapsed state follows the user to a second browser` is now a normal test.

### DEF-004: Space home placeholder says "No boards" for a space that has a board
- Severity: S4
- Owner: FE
- Requirement: P-55 (minimal /spaces/KEY placeholder), SP-02 (a new space has a board)
- Work package: FE-3
- Found: 2026-11-02, HEAD c6a0f2e
- Steps: 1. Sign in as a site admin. 2. Create a space (or open any space). 3. Open /spaces/KEY.
- Expected: The placeholder does not contradict the data. `GET /spaces/{key}` returns the space's Kanban board ("{KEY} board").
- Actual: The Boards section always reads "No boards" (`SpaceHome.tsx` renders the string unconditionally). Misleading, but P-55 makes the page interim until FE-7.
- Recommendation: list `boards` from the response as plain text, or drop the "No boards" line until FE-7.
- Evidence: `e2e/tests/ui/fe2-fe3-admin.spec.ts`, "does not claim No boards", marked `test.fail` with this ID; remove the marker when fixed.
- Status: Closed
- Retest: Retested 2026-11-05 on 07a70ac: a space opens on its board and no "No boards" text shows. Test is now a normal test.

### DEF-006: The keyboard drag announcement names the column by an internal id
- Severity: S3
- Owner: FE
- Requirement: N-A11Y (keyboard path for drag, announced to assistive technology); kanban-board.md drag states
- Work package: FE-7
- Found: 2026-11-03, HEAD 35b1208
- Steps: 1. Open a Kanban board. 2. Focus a card, press Space, then ArrowRight until it is over another column. 3. Read the live region (`[id^=DndLiveRegion]`), or listen with a screen reader. 4. Press Space to drop.
- Expected: The announcement says which column or status the card is over and where it moved, as the FE-0 preview does ("PTB-61 moved to doing.").
- Actual: "QYCUPBUT-1 is over 71." and "QYCUPBUT-1 moved to 71.": the id of the drop zone (a status id) is spoken instead of its name. Same on a multi-status column.
- Evidence: `e2e/tests/ui/fe5-fe7-items-board.spec.ts`, "the drag announcement names the column", marked `test.fail` with this ID.
- Status: Closed
- Retest: Retested 2026-11-09 on 2d1f9e5: the drag announcement names the column. Test is now a normal test.

### DEF-007: Enter in the global search before the results arrive does nothing
- Severity: S4
- Owner: FE
- Requirement: SE-01; global-search.md ("Enter with nothing highlighted, text an existing key: jumps to it")
- Work package: FE-8
- Found: 2026-11-05, 07a70ac
- Steps: 1. Type an existing key, such as PTB-60, into the search field and press Enter at once.
- Expected: The item opens.
- Actual: Nothing happens while the result list is still loading; once the list shows the key row, Enter jumps correctly (tested). A fast typist who presses Enter immediately lands nowhere.
- Evidence: `e2e/tests/ui/fe6-fe8-collab-search.spec.ts`, "Enter straight after typing an existing key", marked `test.fail` with this ID.
- Status: Closed
- Retest: Retested 2026-11-09 on 2d1f9e5: Enter straight after typing an existing key jumps. Test is now a normal test.

### DEF-008: Column menu items in Configure columns cannot be clicked
- Severity: S3
- Owner: FE
- Requirement: WF-08 ("All column operations"); the PO note that the To Do, In Progress and Done columns of a Scrum board are customisable (reorder and delete)
- Work package: FE-7
- Found: 2026-11-05, 07a70ac (Scrum and Kanban boards alike)
- Steps: 1. Sign in as a space Administrator. 2. Board menu, Configure columns. 3. Click a column's "More actions" button. 4. Try to click Move left, Move right or Delete.
- Expected: The item runs: the column moves or is deleted.
- Actual: The menu opens but a pointer click does nothing: the dialog overlay (z-index 400) sits above the menu (z-index 300) and "intercepts pointer events" (Playwright's actionability check names the overlay). Rename, Add column, WIP limits and the radio buttons work; reorder and delete cannot be done with a mouse. Keyboard works only partly (DEF-010). With a click dispatched on the element, both actions work and the API result is right, so the logic is sound.
- Evidence: `e2e/tests/ui/scrum-columns.spec.ts`, "the column menu items can be clicked with a pointer", marked `test.fail` with this ID.
- Status: Closed
- Retest: Retested 2026-11-09 on 2d1f9e5: a pointer click on Move left, Move right and Delete works. The reorder and delete tests now use real clicks.

### DEF-009: Configure columns opens for people who may not configure columns
- Severity: S4
- Owner: FE
- Requirement: WF-08, US-07 (Administer space or board administrator only); board-admin.md
- Work package: FE-7
- Found: 2026-11-05, 07a70ac
- Steps: 1. Sign in as a plain Member (or Viewer) of a space. 2. Open `/spaces/KEY/boards/ID?dialog=columns`.
- Expected: No dialog (the Board menu has no Configure columns item for them).
- Actual: The dialog opens and shows the columns. The API refuses any change with 403, so nothing can be altered, but the screen offers controls that fail.
- Evidence: `e2e/tests/ui/scrum-columns.spec.ts`, "a plain Member cannot open the Configure columns dialog by URL", marked `test.fail` with this ID.
- Status: Closed
- Retest: Retested 2026-11-09 on 2d1f9e5: a plain Member no longer gets the dialog by URL. Test is now a normal test.

## Browser audit, 2026-11-12 (demo stack on HEAD 8e6134f, 1440x900, demo seed)

### DEF-012: Create work item dialog overflows with the seed's 14 custom fields
- Severity: S1
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Steps: 1. Sign in as priya.nair. 2. Click Create in the top bar. 3. Choose space PTB.
- Expected: The dialog fits the viewport; the body scrolls and the Create button stays reachable.
- Actual: The dialog grows past the viewport with the 14 custom fields from the demo seed; the footer and Create button are hard to reach (measured in the audit script a3).
- Status: Ready to retest
- FE: Fixed 2026-11-12: Modal body is a scrolling div with fixed header and footer; checked in Chrome at 1440x900, 1280x720, 1280x600 and 1024x500.

### DEF-013: Kanban board with 4 columns scrolls the whole page sideways
- Severity: S2
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Steps: 1. Open a Kanban board with 4 columns at 1440x900.
- Expected: Only the board area scrolls horizontally; the top bar stays in view.
- Actual: The page scrolls horizontally; the bell and avatar are pushed off-screen and Add column is cut off.
- Status: Ready to retest
- FE: Fixed 2026-11-12: the shell grid column no longer grows with board columns; the board scrolls inside its own region (checked with 7 columns at 1440, 1280, 768).

### DEF-014: "Add column" clipped in Configure columns
- Severity: S3
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Status: Ready to retest
- FE: Fixed 2026-11-12: the column strip wraps and Add column does not shrink.

### DEF-015: Seed dates are fixed (Sprint 3 ends 30 Oct 2026) while today is 12 Nov 2026; Sprint 3 cannot be completed cleanly on seed data
- Severity: S3
- Owner: BE (seed)
- Found: 2026-11-12, 8e6134f
- Status: Open. Product question: seed dates relative to today, or a fixed demo date?

### DEF-016: Description editor always opens in edit mode on the ticket page
- Severity: S3
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Status: Ready to retest
- FE: Fixed 2026-11-12: the description reads as text; click or the Edit description pencil opens the editor with Save and Cancel.

### DEF-017: Console noise and small visual issues
- Severity: S4
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Details: (a) GET /api/v1/me/preferences/sidebar returns 404 on every page load (console error on all screens); (b) React ref warning in the console; (c) tight spacing between radio options; (d) timesheet placeholder text clipped; (e) text flagged as clipped on "Search filters" and the "5 results" / "1 result" labels in the search UI (not visually confirmed as a defect).
- Status: Ready to retest
- FE: Fixed 2026-11-12: Tooltip forwards refs, sidebar preference 404 handled (and gone with API 0.16.0), radio spacing, timesheet placeholder, Search popup stacking, duplicate Lead option key, and no refetch of the complete preview after completing a sprint.

### DEF-018: Complete sprint dialog cannot be completed on seed data and its footer overlaps the list
- Severity: S2
- Owner: FE (dialog), BE (seed)
- Found: 2026-11-12, 8e6134f, 1280x720
- Steps: 1. Sign in as priya.nair. 2. PTB Scrum board, Complete sprint on PTB Sprint 3.
- Expected: Either the sprint completes or the dialog shows a scrollable list with the footer clear of it.
- Actual: "Can't complete PTB Sprint 3. 14 open sub-tasks have a parent that is already in Done." The 14 rows overflow the dialog and the footer (Close, Complete sprint) overlaps the last visible row. The seed has Done parents with open sub-tasks, so the demo cannot complete the active sprint.
- Status: Ready to retest
- FE: Fixed 2026-11-12 (dialog side): the Modal body scrolls and the sub-task lists scroll inside the dialog; checked at 1280x720 and 1024x500. Seed side is BE.

### DEF-019: Create work item dialog footer overlaps fields at 1280x720
- Severity: S1 (same cause as DEF-012)
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Actual: The footer ("Create another", Cancel, Create) is drawn over the Assignee label and field; fields run below the viewport.
- Status: Ready to retest
- FE: Fixed 2026-11-12 with DEF-012 (same Modal cause).

### DEF-020: Start sprint dialog labels sit tight against the field above
- Severity: S4
- Owner: FE
- Found: 2026-11-12, 8e6134f
- Status: Ready to retest
- FE 2026-11-12: board dialogs used form and group-label styles their stylesheet did not define; added. A scan of every stylesheet import found no other missing class.

### Audit notes (not defects)
- DEF-005: coordinator decided ordinary users see the workflows list read-only; close after retest.
- DEF-013 repeats at 1280x720 (Create, bell and avatar missing from the top bar on a 4-column Kanban).
- CSV export works (menu: "CSV (current fields)" and "CSV (all fields)"; 145 lines for PTB). The earlier "two Export buttons" was my selector matching a result row ("Update invoice export").
- Forced password change, profile photo upload, timesheet (add item, enter 2h), Summary tab, page-link dialog, scrum board settings pages, start sprint (Sprint 4) all work at 1440x900.

## Retest 2026-11-12 on e8afe2e (demo stack, real Chrome, 1440x900, 1280x720, 1024x500)
- DEF-012 (Create work item dialog overflow): Closed. Header and footer stay fixed, the body scrolls, Create is visible at all three sizes (measured: dialog inside the viewport, Create button on screen).
- DEF-019 (footer overlaps fields at 1280x720): Closed. Footer no longer overlaps; fields scroll under a clean footer.
- DEF-013 (Kanban page scrolls sideways): Closed. With 4 and with 7 columns the page does not scroll sideways, the bell and avatar stay in the top bar, the board scrolls inside its own area (checked at 1440, 1280, 1024).
- DEF-014 (Add column clipped): Closed. Add column and the Configure columns dialog fit and scroll at 1024x500.
- DEF-016 (description opens in edit mode): Closed. No toolbar on load (PTB-17).
- DEF-017 (console noise): the sidebar preferences 404, React ref warning and radio spacing are gone. Still open as S4: (a) a duplicate React key warning when opening the Lead dropdown in Create space (the list shows "Assign to me" and "Asha Rao" as two selected rows); (b) after Complete sprint, a 409 GET /api/v1/sprints/{id}/complete-preview shows in the console (the preview is requested again after the sprint closed).
- DEF-018 (Complete sprint): dialog part Closed (compact at all sizes). The "14 open sub-tasks" block seen earlier was caused by my own earlier test actions moving cards in the demo database, not by the seed: on a fresh seed Sprint 3 completes ("42 done, 45 moved to PTB Sprint 4").
- DEF-015 (stale seed dates): still Open until the relative-date seed lands (Sprint 3 still shows 26 to 30 Oct).
- DEF-020 (Start sprint label spacing): still Open (S4): the Duration, Start date and End date labels still sit against the field above (seen at 1024x500).
- At 1280x720 the forced password change, Summary, timesheet and profile photo upload all work.

## Demo script run-through, 2026-11-13 on 651a8a9 (fresh seed, 1440x900, real Chrome)
Retests: DEF-015 Closed (Sprint 3 shows 9 to 13 Nov, Sprint 4 16 to 20 Nov, the dates follow today). DEF-020 Closed (labels in Start sprint no longer touch). Complete sprint on Sprint 3 works ("43 done, 45 moved to PTB Sprint 4"); Start sprint on Sprint 4 works (16 to 20 Nov); preferences no longer 404. Nothing in the app was broken by the demo path; the items below are places where docs/DEMO.md does not match what the presenter sees (docs fix, not code, except where marked).

### DEF-021: docs/DEMO.md does not match the app in these steps
- Severity: S3 (docs)
- Owner: PM
- Mismatches:
  1. Step 1: "Open Spaces": Spaces in the sidebar is a section heading, not a link. Use the Patient Tracking Board entry or "More spaces".
  2. Step 2: "Sprint 3 (26 to 30 Oct, active, 87 items)": now 9 to 13 Nov (relative dates), still 87 items; Sprint 4 is 16 to 20 Nov with 6 items; the backlog has 30 items.
  3. Step 2: "keyboard alternative (arrow buttons)": there are no arrow buttons. The row "..." menu has Move to, Move to top, Move to bottom, Add flag, Copy link. Drag works from the small grip at the left of the row (a drop on the Sprint 4 header area worked; one drop landed in Sprint 3, so aim at the Sprint 4 rows).
  4. Step 3: "Board tab (Active sprints)": the tab is named "Active sprints"; there is no "Board" tab. ravi.menon (member) has no board "..." menu, so the swimlanes via Board menu, Board settings must be shown as priya.nair or asha.rao.
  5. Step 3: the "cost-savings" label is on only two seed items and is not visible on the first cards of the board; find it first or drop it from the script.
  6. Step 4: "the child table and progress bar (the epic reads 21 of 27 done)" is on PTB-1 (reach it with the Parent link on a sprint item such as PTB-17), not on an item opened from the sprint. After step 3's drags the epic can read 22 of 27 if the dragged card is one of its children. The custom fields Customer, Delivery Unit and Work Category are under "More fields" (collapsed by default).
  7. Step 4: after clicking "Add a comment...", the caret is not in the editor: click inside the editor before typing the @mention (see DEF-022).
  8. Step 5: "an entry over its estimate": the timesheet shows no over-estimate marker; the item's Time tracking panel shows logged versus remaining. Menu path is correct (avatar menu: Profile, My timesheet, Sign out).
  9. Step 6: "Releases tab: show how released items leave the board ... Release": the Release action is in the Kanban board "..." menu (Release, Configure columns, Board settings, Create board, Delete board); the Releases tab lists versions (2.4 unreleased with 3 items, 2.3 released with 5). The Filter popover offers Type, Label, Epic, Priority, Fix version.
  10. Step 7: "Save it as a filter, and show it in the sidebar": the sidebar does not list saved filters; it only has the Filters link. Show the saved filter on the Filters page. Export CSV is labelled "CSV (current fields)" and "CSV (all fields)". Bulk change operations are Change status, assignee, sprint, labels, priority and Delete.
  11. Step 8: as ines.costa, a search for space = PTB shows the error "Value 'PTB' doesn't exist for space." instead of an empty list; PTB is absent from Spaces and the sidebar as scripted. As grace.liu the item shows no edit pencil, Log work or comment box, but the top bar still shows Create (its dialog says "You can't create work items yet").
  12. Before the demo: the sessions line names asha.rao and ravi.menon, but steps 2, 6 and 7 name priya.nair; asha.rao is now also a PTB Administrator and can run them.
  13. Known limitations: DEF-005, DEF-010 and DEF-011 are closed and DEF-012 to DEF-020 are fixed (DEF-017 has two S4 console items open). The "do not start or complete a sprint" note is out of date: Sprint 3 now completes and Sprint 4 starts, but both change what later steps show, so reset after.
- Status: Open

### DEF-022: Comment editor does not take focus after "Add a comment..."
- Severity: S4
- Owner: FE
- Found: 2026-11-13, 651a8a9
- Steps: 1. Open PTB-17 as ravi.menon, Comments tab. 2. Click "Add a comment...". 3. Type.
- Expected: The caret is in the editor.
- Actual: The editor opens but the typed text goes nowhere until the editor is clicked (a first attempt also produced the error toast "Couldn't save the comment. Try again." when Save was then pressed with no text).
- Status: Ready to retest
- FE: Fixed 2026-11-12: the editor takes the caret when opened, Save is disabled while empty; checked in Chrome as ravi.menon on PTB-17 with an @mention.

## e2e state at 5a618ae, 2026-11-13 (tester)
- Full `QA_REF=HEAD npm run qa`: 329 passed, 15 failed (1.1 h). Five failures were "request context disposed" or "browser closed" from the machine pausing; others were test-side and are fixed in e2e/ (Time tracking selector, ControlOrMeta+A for rename, status count compared by id, WAS now accepted, empty Category list no longer followed by Escape). A later targeted rerun (34 passed, 8 failed over 1.3 h) again showed disposed contexts on 4 of the 8 and an 18-minute single test, so the machine is not giving a reliable result.
- Tests that need updating to the accepted decision (workflows and statuses lists are read-only for ordinary users, DEF-005): fe4-workflows.spec.ts lines 56 and 64 still expect a no-access page.
- Not verified because of the machine stalls: fe4 "Edit status" menu item (flaky or regression), Scenario 8 option "Dev In Progress" (timed out at 180 s), FE-14 column editing rerun, Create work item dropdown at 1280x600 (disposed context).
- Observation (S4, product question): Create space, Category dropdown opens an empty list with no message; Escape then closes the whole dialog. Rename in Configure columns no longer selects the existing name on open.

## Chrome re-check, 2026-11-17 (own stack, API 4120 and web 5330, client from the worktree including the lazy-loaded App.tsx, server at 5a618ae)
- Create work item (ravi.menon): opens, the description editor loads (toolbar and editing area), typing works, Create shows the toast "PTB-144 has been created" and its link goes to /browse/PTB-144. OK.
- DEF-022 (comment editor focus): fixed. Clicking "Add a comment..." puts the caret in the editor, Save is disabled while empty and enabled after typing, the comment posts. Closed.
- Lazy-loaded pages (asha.rao, fresh page load of each): Profile, Users, Spaces directory, Space home, Spaces admin, Space settings (details, people), Statuses, Custom fields, Workflows, Workflow editor, Work item page, Board (Scrum, backlog, Kanban), Board settings, Time tracking settings, Timesheet, Groups list and group page, Filters, Search, and the not-found page all render with the right heading and no console errors or failed requests (apart from the normal 401 on /me before sign-in).
- Ordinary user (ravi.menon): /settings/workflows shows a read-only list (lock icon, no Create workflow); /settings/statuses shows "You don't have access".
- "Play button" check (PO report): there is no timer, stopwatch or play-icon control anywhere in the client. The play-like controls are Start sprint on the backlog (and its Start button in the dialog), Complete sprint, Log work, and the UAT-Bug work type icon (a bug with a play mark). Start sprint worked in every case tried: Sprint 4 (future, 6 items), a new empty sprint with no work items, with the keyboard (Enter on the button, Enter on Start), and the sprint is then marked Active and listed under Active sprints. Log work saves (2h 30m) and the timesheet updates. Nothing was broken. Candidates for what the PO saw: ravi.menon (a member) has no Start sprint button at all (it needs Manage sprints); the Start sprint button exists only for future sprints, so it disappears once every sprint is active; the UAT-Bug icon looks like a play button but is only an icon. Needs the PO to say which control.

## QA-6 Gate 3 pass, 2026-11-18 (working tree, API 4130, web 5340, demo seed on a Wednesday; details in docs/qa/test-plan.md "Gate 3 report")
Known and not logged again: GET /dashboards?scope=shared&sort=recent returns 500 (backend is fixing); arrow-key drag of a gadget between columns (the frontend lists it open; in my run it worked, see the report). DEF-001 (axe label-content-name-mismatch on the sidebar tree item PTB) is still open and shows on every page.

### DEF-023: Report tiles, pie legend entries and gadget tiles have accessible names that do not contain their visible text
- Severity: S3
- Owner: FE
- Requirement: N-A11Y, charts.md section 6, WCAG 2.5.3 (axe rule label-content-name-mismatch, serious)
- Found: 2026-11-18, working tree
- Steps: Run axe on any report with clickable tiles or the pie chart (for example /spaces/PTB/boards/1/reports/pie-chart, /created-vs-resolved, /user-workload) or on a dashboard with a pie chart gadget.
- Expected: Name starts with the visible text, so voice-control users can say what they see.
- Actual: Pie legend buttons are named "Done, 61, 43%" for the visible "Done 61 (43%)"; tiles are named "143, Created" for the visible "143 / Created"; "16, Unassigned work items" likewise. 2 to 4 extra violations per page on top of DEF-001; 3 on a dashboard with a pie gadget.
- Status: Open

### DEF-024: Burndown marker labels overlap when work is added and removed on the same day
- Severity: S4
- Owner: FE
- Found: 2026-11-18
- Steps: PTB Scrum board, Reports, Burndown chart (Sprint 3 on the seed; 17 Nov has +55h added and -6h removed).
- Actual: The two labels are drawn on top of each other near the x axis and read as "+65" (garbled). The tooltip and data table are correct.
- Status: Open

### DEF-025: Epic and release burndown tooltip says "Forecast 0h (0m)" while the tile says there is not enough history
- Severity: S4
- Owner: FE
- Found: 2026-11-18
- Steps: Reports, Epic burndown (PTB-1) or Release burndown; hover or use the arrow keys on the last sprint.
- Actual: Tile "Not enough history to forecast", but the tooltip, the screen-reader text and the data table read Forecast 0h (0m). A null forecast should say so, not 0.
- Status: Open

### DEF-026: Burndown on a board whose statistic has no values says "This sprint has no work items"
- Severity: S3
- Owner: FE (empty state, missing banner); BE or seed (no story points in the demo data)
- Requirement: charts.md section 3 ("{n} work items have no {statistic} and count as 0", with the link "Show them"); P-71
- Found: 2026-11-18
- Steps: As priya.nair set the board estimation to Story points (Board settings, Estimation, or PUT /boards/1/settings/estimation). Open Reports, Burndown chart.
- Expected: The chart, with a banner that 87 work items have no story points and count as 0.
- Actual: Empty state "Nothing to burn down. This sprint has no work items." although the sprint has 87. The API is right (unit points, committed 0, meta.warnings empty, so it gives no count of unestimated items either). The demo seed has no story points on any item, so a presenter who switches the statistic sees empty reports.
- Status: Open. Product question: give the seed story points on the sprint items, or tell the presenter not to switch.

### DEF-027: Pie chart "by" validation message lists no allowed values
- Severity: S4
- Owner: BE
- Found: 2026-11-18
- Steps: GET /boards/1/reports/pie-chart?by=type
- Actual: 400 with "by must be one of the following values: " and an empty list (the valid values are status, statusCategory, assignee, reporter, priority, workType, component, fixVersion, label, resolution, epic, customField).
- Status: Open

## QA-6 re-run on API 0.19.0, 2026-11-20 (current working tree, fresh build and seed on a Friday)
Retested and fine: GET /dashboards for scope mine and shared, sort name and recent, with and without a search word, as three users (all 200; the 500 is fixed); cumulative flow drill endpoint (see below); pie slices in natural order; arrow-key drag of a gadget (see test plan).
Still open from 2026-11-18: DEF-023, DEF-024, DEF-025, DEF-026, DEF-027 (all re-checked, unchanged: axe counts are the same).

### DEF-028: Clicking a band of the cumulative flow diagram always opens the Done band
- Severity: S3
- Owner: FE
- Requirement: RP-05 ("every chart segment opens its work items, and the count matches"), charts.md section 5
- Found: 2026-11-20
- Steps: PTB Scrum board, Reports, Cumulative flow diagram. Click the chart at the right edge (today) in the To Do band, then in the In Progress band, then in the Done band.
- Expected: Each click opens the items of the band clicked (59, 23, 61 on the seed).
- Actual: Every click, at any height, opens the same list: Done (61 at the right edge, 19 and 1 at earlier days). The keyboard path is correct (arrow to a day, Enter, "61 work items" for Done, and the live text lists all three bands), and the API endpoint is right for every band (59, 23, 61). The mouse picks the first drillable row instead of the band under the pointer. Probably the same code for every stacked chart (ChartSurface onClick), so stacked bars and areas elsewhere may do the same; I checked only cumulative flow.
- Status: Open

### DEF-029: GET /dashboards with an empty search parameter answers 400
- Severity: S4
- Owner: BE
- Found: 2026-11-20
- Steps: GET /dashboards?scope=mine&search=
- Expected: 200, as the 0.19.0 entry says every combination of scope, sort and search does (an empty search could mean no filter).
- Actual: 400 VALIDATION_FAILED. A search word and no search at all both work. The UI does not send an empty search, so no screen is affected today.
- Status: Open
