# iJIRA demo script

Audience: mixed (team members, leads, sponsors). Data is the fictional seed (P-15). Password for every login: `ijira-demo-pass1`.

## Before the demo
1. `npm run db:reset`, then `npm run db:seed`, then `npm run dev` (see docs/RUN.md). Open http://localhost:5173.
2. Use two browser profiles: one signed in as **asha.rao**, one as **ravi.menon**. Sessions end after 8 hours idle, so sign in again within the hour before.
3. Rehearse once. Click paths below follow the screen specs in docs/design/screens/; exact labels may differ slightly, so check them in the rehearsal. Gate 1 and Gate 2 sign-off by the tester is still pending, so treat every part as "built, not yet signed off".

## Who to sign in as
| Login | Role | Use for |
|-------|------|---------|
| asha.rao | Site admin | Setup, admin screens, custom fields |
| priya.nair | PTB space admin | Boards, sprints, columns |
| ravi.menon | PTB member (developer) | Daily work, logging time |
| grace.liu | PTB viewer | Read-only proof |
| ines.costa | FIN space lead only | Space isolation |

## 20-minute path

**1. Sign in and For you (2 min), ravi.menon.** Sign in. Point out the shell: sidebar, top bar, For you tabs (assigned, recent, starred, watched). Open Spaces, then the PTB space.
Shows: the JIP team's daily start point.

**2. Scrum backlog and sprint planning (4 min), priya.nair.** Spaces, PTB, the Scrum board, Backlog tab.
- Point out Sprint 3 (26 to 30 Oct, active, 87 items), the future Sprint 4 and the undated backlog items below.
- Point out that an item with only a due date does not join a sprint by itself (D-04). Drag two dated items from the backlog into Sprint 4. Show the keyboard alternative (arrow buttons) if asked.
- Open the sprint menu: show Start sprint (duration presets end on the last working day, P-49; end date editable) but do not start it.
Shows: Scrum sprints and the backlog.

**3. Active sprints and committed dates (3 min), ravi.menon.** Board tab (Active sprints).
- Point out the card details: overdue and due-today icons, flagged items, the cost-savings label, the status lozenge.
- Drag one of your cards To Do to In Progress to Done. On Done the resolution is set; drag it back and it clears (P-07).
- Show the Active sprints swimlanes from the board settings (Board menu, Board settings).
Shows: committed dates, overdue icons, daily workflow.

**4. Work item, custom fields, comments (3 min).** Open an item from the sprint.
- Show the description with Expected outcome, the child table and progress bar (the epic reads 21 of 27 done), and the custom fields: Customer, Delivery Unit, Work Category.
- Add a comment with an @mention. Switch to the history tab.
- Say the field options are placeholders; the team's real options load later (P-25).
Shows: the JIP field set.

**5. Work logs and timesheet (2 min), ravi.menon.** On the item, Log work (for example 2h 30m). Then profile menu, My timesheet.
- Point out the week grid, the daily totals, and an entry over its estimate.
Shows: work logs, estimate roll-up, timesheet.

**6. Kanban requests (2 min), priya.nair.** PTB, the Kanban board.
- Show the quick requests, group by assignee, the toolbar search and Filter. Custom filters are hidden in Phase 1 (P-44).
- Show Configure columns (Board menu): rename a column, add one, point out the status created for it (P-61, P-62). Use the keyboard or the menu items, see limitations.
- Releases tab: show how released items leave the board. Only Administer space holders can Release (P-46).
Shows: Kanban requests and board columns.

**7. Search, saved filters, bulk edit (3 min), priya.nair.** Top bar search, then Filters or the search page (/search).
- Type PTB-60 to jump to an item. On the search page switch Basic to Query and run, for example, `status = "In Progress" ORDER BY priority`. Save it as a filter, and show it in the sidebar.
- Select several results, then bulk edit: change priority or assignee (max 1,000 items, P-56). Export CSV (capped at 10,000 rows, P-57).
Shows: search, query language, bulk edit.

**8. Permissions (1 min).** As grace.liu, open an item: no edit controls. As ines.costa, search PTB items: nothing returned and PTB is absent from Spaces (P-14).
Shows: roles and space isolation.

## 10-minute path
Steps 1 (1 min), 2 (2 min), 3 (2 min), 4 (2 min, skip the comment), 5 (1 min), 8 (1 min) and 7 (1 min, PTB-60 jump only). Skip Kanban and bulk edit; mention them.

## Optional, admin, if time allows (asha.rao)
- Settings, Users: add a person with a role. Settings, Statuses and Workflows: show the status list with the final flag, and the workflow list view. The seed uses only To Do, In Progress and Done (P-22).
- Settings, Custom fields: show the field list.
- Settings, Groups: user groups.

## Don't demo (not built, best effort, or deferred)
- Reports, burndown, velocity, dashboards, Excel export (Phase 3, BACKLOG.md).
- Email, Teams, automation, Git integration, the Jira importer, REST tokens, dark theme (Phase 4).
- Timeline, Calendar, Forms tabs: hidden by decision (P-02).
- SSO and hosting (P-11); the app runs locally only.
- The real team statuses, workflows and custom-field options: not loaded yet (P-23, P-25). Do not call the seed statuses the team's.
- The visual canvas of the workflow editor: best effort; show the list view only.
- Restoring a deleted board: no such screen (P-47).
- Scale at 100,000 items: tested, but not part of the demo.
- A side-by-side comparison with Jira: no named reviewer yet.

## Known limitations to avoid (docs/DEFECTS.md, 2026-11-12)
- **DEF-010:** the Configure columns column menu has keyboard quirks (End does not reach Delete; first item not focused on open). Use the mouse for column actions.
- **DEF-011:** saved filter names are not unique ignoring case. Use a clearly new name, and do not save two names differing only by case.
- **DEF-001:** an accessibility finding on the expanded tree item in the sidebar. Do not run an accessibility tool live.
- **DEF-005:** the Workflows page shows its list to ordinary users, who also get a Create workflow button. Show Statuses and Workflows only as asha.rao.
- **DEF-002:** Customize sidebar is present or absent depending on retest; skip it.
- The latest commit may be a work-in-progress save from a usage limit. Run `npm test` and `npm run qa` before the demo, and drop any part whose test fails.
- Do not start a sprint or complete one in the seed unless you can run `npm run db:reset` right after; both change what later steps show.
- Reset the data (`npm run db:reset`, `npm run db:seed`) after every rehearsal.
