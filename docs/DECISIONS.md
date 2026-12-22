# iJIRA decision log

The Product Owner (PO) makes all product decisions. The project manager records them here. Nobody on the team decides a pending item; work that reaches one stops until it is answered.

"Spec" means *iJIRA — Product Specification* (30 Oct 2026). "JIP" means *Jira in Practice and the Team Dashboard* (30 Oct 2026). P- numbers are kept once decided, because PLAN.md cites them.

## Decisions made

| ID | Date | Decision | Effect |
|----|------|----------|--------|
| D-01 | 2026-11-01 | Stack: React frontend, Node.js backend, PostgreSQL. | Confirms spec section 15's suggestion. |
| D-02 | 2026-11-01 | This build covers spec release Phases 1 and 2 only. Phases 3 and 4 come later. | See PLAN.md section 2 and BACKLOG.md. |
| D-03 | 2026-11-01 | Backend framework: NestJS with TypeScript. | The Express draft in `server/package.json` gets replaced. |
| D-04 | 2026-11-01 | Setting a due date does not add a ticket to a sprint automatically. It stays manual, as in Jira. | Closes the third open question in spec section 16. |
| D-05 | 2026-11-01 | The team's internal dashboard (Resource, Exception, RAG status) is out of this build and is logged as a planned future phase. | See BACKLOG.md. |
| D-06 | 2026-11-01 | Jira in Practice is the use case. It drives seed data and realistic scenarios. | See PLAN.md section 7. |
| D-07 | 2026-11-02 | Agent work moves to five project agents on Sonnet, defined in `.claude/agents/`, to cut usage. The earlier Opus agents are retired. | New agents start from the docs; see HANDOFF.md. |
| P-01 | 2026-11-01 | **Visual reference: spec and public documentation only.** No screenshots or recording are coming. The PO accepts more correction rounds. | Token values and layout are best effort from public docs. This limits the side-by-side review (U-SBS). The spec's "confirm against a live Jira screen" cannot be done. |
| P-02 | 2026-11-01 | **Hide items with nothing behind them.** Build Summary now and List in Phase 2. Timeline, Calendar, Forms go to backlog. Reports, Development, Dashboards, Plans, app switcher and help are hidden. Improve and feedback are omitted. | Also hidden: the Notifications, Automation and Development tools settings pages, the item's Automation panel, and insights toggles (accepted per-item list). |
| P-03 | 2026-11-01 | **One space can hold both board types.** Tabs follow the selected board. | Board type belongs to the board. The Scrum template becomes available in Phase 2, when Scrum boards exist. |
| P-04 | 2026-11-01 | **Scope split accepted.** In: TT-08 timesheet (last in Phase 2), IN-03 linked pages (Phase 2), Print. Backlog: US-08, SE-05, US-01 SSO for now, item export to Word and XML. Phase 3: RP-04, Excel export. CSV ships in Phase 2. | |
| P-05 | 2026-11-01 | **NT-01 in-app notifications are in this build.** Email and Teams stay in Phase 4. | Built at the end of Phase 1. |
| P-06 | 2026-11-01 | **SUPERSEDED as a seed input by P-22 and P-23; kept as a reference for the later admin setup.** Status categories, spec list with changes, subject to team confirmation. QA Pass, UAT Pass, Bug Fixing, QA Fail, UAT Fail and SME Analysis move to In Progress; the rest as spec. | See the reference list below. |
| P-07 | 2026-11-01 | **Meaning of done (PO's modified answer).** The last column decides sprint completion and the green tick. Status category decides progress and colors only. Resolution is set only when a ticket enters a final status (Done, Deployed or Closed), not every Done-category status, so tickets at QA Pass or UAT Pass are not marked resolved. | **Deviates from the spec:** changes the "Resolution" field note in section 6 and narrows WF-01. Needs a final-status concept in schema and workflow. Detailed by P-17 to P-21. Until the team's statuses are loaded, only Done is final (P-23). |
| P-08 | 2026-11-01 | **SUPERSEDED by P-22, except that new spaces default to a simple allow-all workflow, which still holds.** Workflow and columns: the designer proposes real transitions and column mapping from JIP's flow; the PO approves before the BE-8 seed.** New spaces default to a simple allow-all workflow. Whether bugs follow a different workflow goes in the designer's proposal for PO approval. | New package DS-5P. |
| P-09 | 2026-11-01 | **Open sub-tasks block sprint completion only under a parent in the last column.** Otherwise sub-tasks move with their parent. | **Deviates from SC-16 and its spec acceptance test**; test reworded in PLAN.md. Open defined by P-19. |
| P-10 | 2026-11-01 | **Pilot alongside Jira, no sync.** | Closes the second open question in spec section 16. Cut-over follows Phase 4. |
| P-11 | 2026-11-01 | **Containerised, with password sign-in. Hosting and SSO are decided before the pilot.** | The first open question in spec section 16 is deferred, not closed. |
| P-12 | 2026-11-01 | **NFRs.** Apply now: security (minus SSO), audit logging, time zones, resource-file strings, keyboard shortcuts, WCAG 2.1 AA, browsers and tablet, live updates within 5 s, response-time targets tested at 100,000 items. Deferred: proof at full scale, backups, 3-year retention. | |
| P-13 | 2026-11-01 | **Minimal user groups, managed by site admins.** | Added to the plan as U-GRP. |
| P-14 | 2026-11-01 | **Spaces are visible to members only; site admins see all.** | Also confirms assumption A-04. |
| P-15 | 2026-11-01 | **Fictional seed data.** | Field names stay as in WI-03; option values are placeholders. |
| P-16 | 2026-11-01 | **Keep the iJIRA name in one setting. No legal review needed (PO's modified answer).** | |
| P-17 | 2026-11-01 | **A final status turns off the overdue warning.** | Settles A-08. |
| P-18 | 2026-11-01 | **A final status strikes through the key in SC-04.** The PO chose this over the recommended Done category. | |
| P-19 | 2026-11-01 | **A sub-task is open if it is not in the board's last column.** | Applies the P-09 rule. |
| P-20 | 2026-11-01 | **A final status counts as completed for the Summary counter and the KB-06 sub-filter, dated by resolved time.** | |
| P-21 | 2026-11-01 | **Final status mechanics.** A site-wide flag on a status. Admins can mark others; default is not final. Leaving a final status clears the resolution. A move between final statuses (Deployed to Closed) keeps the first resolved time. The set-resolution post-function works only on final statuses. | See P-24. |
| P-22 | 2026-11-01 | **DS-5P rejected for now.** The board is Jira's default: three columns (To Do, In Progress, Done), each holding the status of the same name. The workflow is Jira's default: To Do, In Progress, Done, any status to any other, for all work types including bugs. No team statuses, mappings or workflows are pre-loaded, because the order of steps is inferred, not confirmed. No Hold status for now. | `docs/design/workflow-proposal.md` stays as an unapproved reference only. |
| P-23 | 2026-11-01 | **The team's real statuses, workflows and column layout are added later by an admin**, through board settings and the workflow editor, once the team confirms them. Only Done is seeded as final. | **Deviates from WF-02** ("must be created at setup"). The admin paths become critical (PLAN.md section 5.6). |
| P-26 | 2026-11-01 | **Accepted from the designer's list.** Cards show a status lozenge when a column holds several statuses (addition to SC-12). No role restrictions on moves at the start. No required comment on Fail moves. | The WF-04 rule types are still built and tested; none is seeded. |
| P-27 | 2026-11-01 | **The product name is changed by API, for admins only; no screen.** | Refines P-16. |
| P-28 | 2026-11-01 | **A bare number in a duration, such as 3, means hours.** | Refines TT-02. |
| P-24 | 2026-11-01 | **Changing a status's final flag recalculates at once.** Items in that status gain or lose resolution immediately, dated at the change, with history logged. | Applies in BE-3. |
| P-25 | 2026-11-01 | **The team's real setup must be loaded before the pilot starts.** | Pilot precondition; see BACKLOG.md team setup item. |
| P-29 | 2026-11-01 | **Deleting a user anonymises them.** Name and email become "Former user", credentials are cleared, and there is no restore. | Refines US-02. See P-38. |
| P-30 | 2026-11-01 | **Passwords: 8 to 128 characters, length rule only.** Change is forced at next sign-in after an admin reset, and for new admin-created accounts. | Refines US-01, US-02. |
| P-31 | 2026-11-01 | **Profile editing.** Email, employee ID and weekly capacity are admin-only. Display name, avatar and time zone are self-editable. | Refines US-03. |
| P-32 | 2026-11-01 | **Avatar upload added, delivered with file storage in BE-5.** | Addition to US-03. |
| P-33 | 2026-11-01 | **The last active site admin can't be deactivated, deleted or demoted.** | Addition to US-02, US-05. |
| P-34 | 2026-11-01 | **For you's Assigned to me excludes final-status items.** | Refines NV-03. |
| P-35 | 2026-11-01 | **The Releases tab shows on both board types.** | Refines SP-05, KB-01. |
| P-36 | 2026-11-01 | **The creator and commenters auto-watch; the assignee doesn't automatically.** | Refines the Watchers field. |
| P-37 | 2026-11-02 | **Boards can be deleted** by holders of Administer space, as a soft delete. Items stay, deletion is blocked during an active sprint, and the space's last board can't be deleted. | Refines SP-04. |
| P-38 | 2026-11-02 | **Anonymising (P-29) also clears username, employee ID and avatar.** Text others wrote is left as is; history shows "Former user" through the user link. | Refines P-29. |
| P-39 | 2026-11-02 | **Only site admins archive or delete spaces. Archived spaces are hidden from members.** (Designer Q5, option A.) | Refines SP-03. |
| P-40 | 2026-11-02 | **Only Done-category statuses can be final.** (Designer Q6, option A.) | Refines P-21. |
| P-41 | 2026-11-02 | **Only site admins edit workflows; space admins choose a workflow per work type.** (Designer Q7, option A.) | Resolves the US-05 / US-07 conflict: "Administer space" covers choosing, not editing. |
| P-42 | 2026-11-02 | **The seeded default workflow is read-only; copy it to change it.** (Designer Q8, option A.) | Refines P-22. |
| P-43 | 2026-11-02 | **Archiving an item needs Delete permission. It is restored from a banner on the item, and Share copies the link.** (Designer Q9, option A.) | Refines the item menu. |
| P-44 | 2026-11-02 | **Kanban custom filters are hidden in Phase 1.** They return in Phase 2 with board quick filters (SC-19) and the query language. (Designer DS-6 Q1, option A.) | Refines KB-02; the Phase 1 check no longer expects them. Applies P-02. |
| P-45 | 2026-11-02 | **People found by global search open a small profile card** (name, email, time zone). There is no profile page for other users. (Designer DS-6 Q2.) | Refines SE-01. |
| P-46 | 2026-11-02 | **Only holders of Administer space can Release** on a Kanban board. (Designer DS-6 Q3.) | Refines KB-06. Releasing creates versions, which only they manage. |
| P-47 | 2026-11-02 | **Deleted boards have no restore screen.** Their items stay in the space. | Refines P-37. |
| P-48 | 2026-11-02 | **The Summary tab's due-soon count excludes final-status items.** | Refines the Space Summary tab; consistent with P-17 and P-20. |
| P-49 | 2026-11-02 | **Sprint duration presets end on the last working day of the n-th week, using the SC-21 working-days setting. The end date stays editable.** | Refines SC-08. |
| P-50 | 2026-11-02 | **Only holders of Manage sprints move items between sprints and the backlog. Reordering within a list needs only edit rights.** | Refines SC-05. |
| P-51 | 2026-11-02 | **On a shared sprint (SC-07), holders of Manage sprints on any sharing board can Start or Complete it. Only the owning board edits, reorders or deletes it.** | Refines SC-07, SC-08. |
| P-52 | 2026-11-02 | **A new Scrum board's default estimation statistic is original time estimate. Story points remain a setting.** | Refines SC-20. |
| P-53 | 2026-11-02 | **An assignee must be a member of the space.** Site admins with no role in the space must be added first. | Refines the Assignee field. |
| P-54 | 2026-11-02 | **@mentions in descriptions notify, as in comments.** | Refines WI-07, P-05. |
| P-55 | 2026-11-02 | **Keep a minimal /spaces/KEY placeholder page until the board lands.** | Interim FE page. |
| P-56 | 2026-11-02 | **Bulk edit offers only WI-11's operations** (status, assignee, sprint, labels, priority, delete; max 1,000 items). No bulk Move or Archive. | Refines WI-11. |
| P-57 | 2026-11-02 | **CSV export is capped at 10,000 rows.** | Refines SE-02. |
| P-58 | 2026-11-02 | **Deleting a saved filter is blocked while boards use it. Deleting a user group makes filters shared with it private to their owners.** | Refines SE-04, U-GRP. |
| P-59 | 2026-11-03 | **Scrum comes before search, For you, custom fields and the full query language.** Scrum boards are heavily used by the team. Build order becomes: backend BE-6, BE-11, BE-12, BE-13, then BE-7, BE-8, BE-9, BE-10, BE-14, BE-15; frontend FE-4, FE-5, FE-7, FE-10, FE-11, FE-12, then FE-6, FE-8, FE-9, FE-13, FE-14. BE-11 and BE-12 use BE-6's minimal board filter. | Reorders PLAN.md section 3 and 5.2. Gates redrawn by P-60. |
| P-60 | 2026-11-03 | **Gates redrawn after P-59.** Gate 1 is Kanban, Scrum, time tracking and the admin setup rehearsal (scenario 8): BE-1 to BE-6, BE-11 to BE-13, FE-1 to FE-5, FE-7, FE-10 to FE-12. Gate 2 is BE-7, BE-8, FE-6, FE-8, IQL, custom fields, search page, bulk edit and CSV, then NFR and regression. | Refines P-59. |
| P-61 | 2026-11-05 | **On a board, the user can add, rename, reorder and delete the To Do, In Progress and Done columns (WF-08).** Board administrators edit them directly on the board and from Configure columns. | Refines WF-08. |
| P-62 | 2026-11-05 | **Adding a column creates a new status named after the column**, with a category chosen (default In Progress, never final), by board administrators. The system copies the workflow into a space-owned workflow so no shared workflow is edited. Accepted consequences: board admins create site-wide statuses; later changes to the shared default don't reach that space; site admins can switch types back. | Refines P-41, P-42. |
| P-63 | 2026-11-05 | **Deleting a column holding tickets in an active sprint warns, then allows.** | Refines WF-08. |
| P-64 | 2026-11-05 | **An empty last column, or changing the last column during a running sprint, warns and allows.** | Refines WF-08, SC-08. |
| P-65 | 2026-11-05 | **Agent models: Haiku for the project-manager agent, Sonnet for the others** (cost). | Ways of working. |
| P-66 | 2026-11-10 | **Create space offers Scrum or Kanban.** The template choice is on the create dialog. | Refines SP-01. |
| P-67 | 2026-11-10 | **Dropdown lists in dialogs stay inside the dialog** and keep a minimum scrollable height. | Refines the component rules. |
| P-68 | 2026-11-17 | **Phase 3 reports are now in this build, Scrum first.** Order: RP-02 (burndown, burnup, sprint report, velocity, epic burndown, release burndown, version report), then RP-03 (Kanban and general reports), plus RP-01 and RP-05. The Reports tab is un-hidden. | Supersedes the Reports part of P-02 and D-02 for Phase 3. Packages BE-16, DS-11, FE-15, QA-6 in PLAN.md. |
| P-69 | 2026-11-17 | **Dashboards (RP-04) are personal dashboards built from gadgets.** They can be shared with a group or a space. Dashboards returns to the sidebar. The team dashboard in D-05 stays out of scope. | Supersedes the Dashboards part of P-02 and P-04's Phase 3 note. Packages BE-17, FE-16. |
| P-70 | 2026-11-17 | **Reports count an item as done when it reaches a final status (`is_final`), which on a board means the last column.** | Closes the open P-07 question (WF-01 "every report"). Dated by resolved time (P-20). |
| P-71 | 2026-11-17 | **Burndown, burnup and velocity follow each board's estimation statistic (SC-20).** | Refines RP-02, P-52. |
| P-72 | 2026-11-17 | **First dashboard gadgets:** Filter results, Assigned to me, Sprint burndown, Created vs resolved, Pie chart, Recent activity. | Refines P-69. |
| P-73 | 2026-11-17 | **Dashboards:** a user can have several; sharing (group or space) is view-only; the owner can mark one as the default, and it shows on For you. | Refines P-69, NV-03. |
| P-74 | 2026-11-17 | **Reports are visible to every space member who can browse, with data filtered by permissions.** Scrum boards show RP-02 and RP-03; Kanban boards show RP-03 only. | Refines P-68. |
| P-75 | 2026-11-17 | **Mid-sprint scope changes (items added or removed after start) show in the burndown.** | Refines RP-02. |
| P-76 | 2026-11-17 | **Excel export stays in the backlog.** CSV remains. | Confirms P-04. |
| P-77 | 2026-11-17 | **No backfill of demo data for reports, but BE-16 adds demo history (sprint membership changes, status changes, work logs) as a seed step.** | Refines BE-16. |
| P-78 | 2026-11-17 | **Reports follow the final flag.** A board whose last column is not a final status shows an information banner on reports. The sprint report and Complete sprint still follow the last column. | Refines P-70, P-07. |
| P-79 | 2026-11-17 | **A version report covers only this board's items**, and says so with a note. | Refines RP-02. |
| P-80 | 2026-11-17 | **The default dashboard is the first tab on For you, and /for-you opens it.** Viewers of a shared dashboard can copy it with "Copy dashboard". | Refines P-73, NV-03. |
| P-81 | 2026-11-17 | **Dashboard defaults accepted:** only your own dashboards can be the default; sharing goes to one group or space at a time, with no Everyone; site admins cannot see other people's dashboards; a user's first dashboard is not made default automatically. | Refines P-69, P-73. |
| P-82 | 2026-11-18 | **The Scope changes table in the sprint reports drops the "By" column for now**, because the history records no actor. It can be added later. | Refines P-75. |
| P-83 | 2026-11-18 | **Cumulative flow stays on the board's current columns.** The chart carries a note that column changes redraw earlier days. | Refines RP-03. |
| P-84 | 2026-12-01 | **Email notifications are in this build, email only.** In-app notifications already exist (P-05, NT-01). Per-user notification preferences, space notification settings (schemes) and Microsoft Teams are not in this build and stay in BACKLOG.md. | Moves part of NT-02, NT-03 from Phase 4. Packages BE-18, DS-12. |
| P-85 | 2026-12-01 | **Emails go out through any SMTP server, set by environment configuration.** The demo uses a local test inbox that catches every email, so nothing real is sent. | Refines P-84. |
| P-86 | 2026-12-01 | **By default the only event that sends an email is "assigned to me".** Mentions, comments on watched items, and status or due-date changes do not email by default. | Narrower than the backlog's NT-02 implies; the PO can widen it later. |
| P-87 | 2026-12-01 | **Emails go out immediately, with a short delay that groups bursts of changes into one email.** | Refines P-84. |
| P-88 | 2026-12-03 | **A second developer, an intern, joins.** Their first week is manual testing on the test site https://ijira.vercel.app. They log defects as GitHub Issues on amirtab27/ijira, not in docs/DEFECTS.md. | Ways of working. |
| P-89 | 2026-12-03 | **Single sign-on with Microsoft Entra ID (US-01, SSO part) comes into this build, built by the intern after the testing week.** It stays a PO-owned product question. Four questions are open in docs/intern-brief.md: how people are matched, whether accounts are created automatically, whether password sign-in stays, and who can use it. | Supersedes the "SSO out for now" part of P-04 and the SSO part of P-11. |
| P-90 | 2026-12-03 | **The Jira importer (IN-04) waits until all features are built and tested.** It runs as the final cut-over step. | Refines P-10. |
| P-91 | 2026-12-03 | **Working rules are in CONTRIBUTING.md.** The intern owns `server/src/sso/`, `server/src/auth/` and the sign-in page. Migration numbers are split: 0019 to 0029 for the PO's work, 0030 to 0039 for the intern's. Changes go through pull requests on branches. | Ways of working; supersedes "only the orchestrator commits" for the intern's work. |
| P-92 | 2026-12-03 | **Test deployment is live:** web on Vercel (https://ijira.vercel.app), API on Render's free plan in Singapore (https://ijira-api.onrender.com), database on Neon in Singapore, created through Vercel, demo data only. The repository amirtab27/ijira is private. | A test deployment only; not the P-11 production hosting decision. |
| P-93 | 2026-12-21 | **Access follows Integra's Jira.** The default space Administrator role runs sprints and the space's settings and people, but no longer deletes or archives work items, edits other people's work logs, or deletes other people's comments. Site admins do, in every space, without needing a role there. Existing Administrator roles are changed by migration 0019; custom roles are left as they are. Everyday item work and sprints still need a space role. | Deliberate change to US-07's Administrator column; refines A-10, P-14, P-43. Not copied: Integra's own review (its point 3) says no role can manage versions, which iJIRA keeps with space Administrators. Guests, app accounts, groups as role members and a shared permission scheme are not built (BACKLOG.md). |
| P-G | 2026-11-01 | **Local git approved, no remote.** The orchestrator commits per work package. Agents run sequentially where they touch the same files. | |

### Reference only: status categories from P-06

**Not seeded (P-23).** For the admin setup, once the team confirms it. Deployed and Closed would then be marked final, per P-07. Hold is included as the team's status; it does not exist in iJIRA for now (P-22).

| Category | Statuses |
|----------|----------|
| To Do | To Do, Open, Re-Opened, Hold, Selected for Development |
| In Progress | In Progress, Ready for Development, Dev In Progress, Code Review, QA In Progress, QA Review, QA Pass, QA Fail, Ready for UAT, UAT In Progress, UAT Pass, UAT Fail, In UAT, SME Analysis, SME Review, SME Fail, Analysis, Bug Fixing, Ready for Release |
| Done | Done, Deployed, Closed |

## Pending PO decisions

None. P-01 to P-92 are closed. P-89's four SSO questions are open (docs/intern-brief.md) and reflected in PLAN.md.

## Outstanding inputs and actions (not decisions)
- **A named reviewer for the side-by-side review.** With no reference (P-01), the review rests on that person's knowledge of Jira. Needed by QA-2.
- **Integra logo in vector or high resolution.** Not answered; the cropped version stays in use.
- *Jira: Overview*, a spec source, not supplied.
- **Hosting and SSO** return before the pilot (P-11).
- **The team's confirmation of its statuses, workflows and columns** comes back when the team is ready (P-23, BACKLOG.md). It must be loaded before the pilot starts (P-25).
- **Assumptions in PLAN.md section 8** stand as the baseline.
