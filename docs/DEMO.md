# iJIRA demo script

Audience: mixed (team members, leads, sponsors). Data is the fictional seed (P-15). Password for every login: `ijira-demo-pass1`. Corrected after the tester's run (DEF-021).

## Before you start (checklist)
1. Reset the data: `npm run db:reset`, then `npm run db:seed`, then `npm run dev` (docs/RUN.md). Open http://localhost:5173.
2. Run `npm test` and `npm run qa` once; drop any part whose test fails.
3. Sign in ahead of time: **priya.nair** (or asha.rao, who is also a PTB administrator) in one browser profile and **ravi.menon** in a second. Sessions end after 8 hours idle.
4. **Sprint-state warning.** Completing Sprint 3 and starting Sprint 4 both work, but each changes what later steps show (counts, the epic's progress, which items are on the board). Do not do either unless it is the last thing you show; after any rehearsal run the reset again. Dragging cards in step 3 can change the epic from 21 of 27 to 22 of 27 if the card belongs to it.
5. Sprint dates in the seed are relative to today. Sprint 3 is the current week with 87 items, Sprint 4 is next week with 6, and the backlog holds 30. Read the dates off the screen; do not quote them.

| Login | Role | Use for |
|-------|------|---------|
| priya.nair, asha.rao | PTB administrator (asha.rao is also site admin) | Boards, sprints, columns, admin screens |
| ravi.menon | PTB member (developer) | Daily work, logging time. Has no board "..." menu |
| grace.liu | PTB viewer | Read-only proof |
| ines.costa | FIN space lead only | Space isolation |

## 20-minute path

**1. Sign in and For you (2 min), ravi.menon.** Point out the shell, sidebar, top bar and the For you tabs. "Spaces" in the sidebar is a heading, not a link: open PTB through the Patient Tracking Board entry or "More spaces".

**2. Scrum backlog and sprint planning (4 min), priya.nair.** PTB, Scrum board, Backlog tab.
- Point out Sprint 3 (active), the future Sprint 4, and the backlog below. A due date alone does not bring an item into a sprint (D-04).
- Drag from the small grip at the left of a row onto the Sprint 4 rows (aim at the rows, not the header; one drop landed in Sprint 3). Alternative without dragging: the row "..." menu has Move to, Move to top, Move to bottom, Add flag, Copy link. There are no arrow buttons.
- Open a sprint menu and show the Start sprint dialog: duration presets end on the last working day (P-49) and the end date is editable. Cancel it.
Shows: Scrum sprints and the backlog.

**3. Active sprints and committed dates (3 min), ravi.menon.** Tab "Active sprints".
- Point out overdue and due-today icons, flagged cards and status lozenges. The cost-savings label is on only two seed items and not on the first cards: find one beforehand or skip it.
- Drag a card To Do, then In Progress, then Done; the resolution is set on Done and clears if you drag it back (P-07).
- Swimlanes: sign in as priya.nair or asha.rao, board "..." menu, Board settings. ravi.menon has no board menu.
Shows: committed dates, overdue icons, daily workflow.

**4. Work item and custom fields (3 min), ravi.menon.** Open PTB-17, then its Parent link to reach the epic PTB-1.
- On PTB-1 show the child table and progress bar (21 of 27 done, or 22 if you moved one of its cards).
- On a task, open "More fields" (collapsed by default) to show Customer, Delivery Unit and Work Category. Say the options are placeholders (P-25).
- Comments tab: click "Add a comment...", then click inside the editor before typing the @mention (known focus bug, DEF-022). If the save toast errors, retype and save again.
Shows: the JIP field set.

**5. Work logs and timesheet (2 min), ravi.menon.** On the item, Log work (for example 2h 30m); the Time tracking panel shows logged against remaining, which is where an over-estimate shows. Then avatar menu, My timesheet, for the week grid and daily totals. The timesheet itself has no over-estimate marker.
Shows: work logs and timesheet.

**6. Kanban requests (2 min), priya.nair.** PTB, Kanban board.
- Show quick requests, Group by assignee, search, and the Filter popover (Type, Label, Epic, Priority, Fix version). Custom filters are hidden in Phase 1 (P-44).
- Board "..." menu: Configure columns (rename, add a column; adding creates a status, P-62), Release, Board settings, Create board, Delete board.
- Releases tab lists versions (2.4 unreleased with 3 items, 2.3 released with 5). Release runs from the board menu and needs Administer space (P-46).
Shows: Kanban requests and board columns.

**7. Search, filters, bulk edit (3 min), priya.nair.** Type PTB-60 in the top-bar search. Then /search: switch Basic to Query, run `status = "In Progress" ORDER BY priority`, save as a new filter, and show it on the **Filters page** (the sidebar has only the Filters link). Select several rows and open bulk edit (Change status, assignee, sprint, labels, priority, Delete; up to 1,000 items). Export is "CSV (current fields)" or "CSV (all fields)", capped at 10,000 rows.
Shows: search, query language, bulk edit.

**8. Permissions (1 min).** grace.liu: the item has no edit pencil, Log work or comment box. The top bar still shows Create, whose dialog says "You can't create work items yet". ines.costa: PTB is absent from Spaces and the sidebar. Do not search PTB as her: it shows an error ("Value 'PTB' doesn't exist for space.") rather than an empty list.
Shows: roles and space isolation.

## 10-minute path
Step 1 (1 min), 2 (2 min), 3 (2 min, no swimlanes), 4 (2 min, no comment), 5 (1 min), 7 (1 min, PTB-60 jump only), 8 (1 min, grace.liu only). Mention Kanban, bulk edit and admin screens without showing them.

## Optional admin segment (asha.rao)
Settings, Users (add a person with a role); Statuses and Workflows (final flag, list view; the seed has only To Do, In Progress, Done, P-22); Custom fields; Groups.

## Don't demo
- Reports, burndown, velocity, dashboards, Excel (Phase 3); email, Teams, automation, Git, importer, REST tokens, dark theme (Phase 4). See BACKLOG.md.
- Timeline, Calendar, Forms: hidden by decision (P-02).
- SSO and hosting (P-11): local only.
- The team's real statuses, workflows and custom-field options (P-23, P-25): not loaded. The seed statuses are not the team's.
- The visual canvas of the workflow editor: best effort; use the list view.
- Restoring a deleted board (P-47): no screen.
- A side-by-side comparison with Jira: no reviewer named yet.

## Known limitations
- Gate 1 and Gate 2 sign-off by the tester is pending; say "built, in final testing".
- Open defects: see docs/DEFECTS.md. At the last check DEF-005, DEF-010 and DEF-011 are closed and DEF-012 to DEF-020 fixed; DEF-017 has two minor console items, DEF-022 (comment focus) is open, and DEF-001 (accessibility finding on the sidebar tree item) was open, so do not run an accessibility tool live.
- Keep Configure columns to simple mouse actions.
- Reset the data after every rehearsal.
