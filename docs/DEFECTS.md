# iJIRA defect log

Owned by the tester. Format and rules are in PLAN.md section 6.3. Add new defects at the top of the Open section.

## Open

<!-- Template:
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
- Status: Open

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
- Status: Open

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
- Status: Open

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
- Status: Open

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
- Status: Open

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
- Update 2026-11-03: the same axe rule also fires on inline-edit value buttons on the work item page (accessible name is the label plus the value, e.g. "Original estimate Add…", which does contain the visible text). Likely the same false positive; the axe tests for FE-5 and FE-7 disable the rule.

## Closed
