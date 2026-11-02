# iJIRA decision log

The Product Owner (PO) makes all product decisions. The project manager records them here. Nobody on the team decides a pending item; if work reaches one, it stops or follows the "interim" line, as stated below.

"Spec" means *iJIRA — Product Specification* (30 Oct 2026). "JIP" means *Jira in Practice and the Team Dashboard* (30 Oct 2026).

## Decisions made

| ID | Date | Decision | Effect |
|----|------|----------|--------|
| D-01 | 2026-11-01 | Stack: React frontend, Node.js backend, PostgreSQL. | Confirms spec section 15's suggestion. |
| D-02 | 2026-11-01 | This build covers spec release Phases 1 and 2 only. Phases 3 and 4 come later. | See PLAN.md section 2 and BACKLOG.md. |
| D-03 | 2026-11-01 | Backend framework: NestJS with TypeScript. | The Express draft in `server/package.json` gets replaced. |
| D-04 | 2026-11-01 | Setting a due date does not add a ticket to a sprint automatically. It stays manual, as in Jira. | Closes the third open question in spec section 16. Matches JIP page 1. |
| D-05 | 2026-11-01 | The team's internal dashboard (Resource, Exception, RAG status) is out of this build and is logged as a planned future phase. | See BACKLOG.md. |
| D-06 | 2026-11-01 | Jira in Practice is the use case. It drives seed data and realistic scenarios. | See PLAN.md section 7. |

## Pending PO decisions

Ranked by how much work each one holds up. "Blocks start" means the named work package should not begin until it is answered.

| ID | Decision | Blocks start? | PM recommendation |
|----|----------|---------------|-------------------|
| P-01 | What does the team have as a visual reference for "exactly like Jira"? | Yes: DS-2 onward | B: PO supplies screenshots of the 10 main screens |
| P-02 | What happens to tabs and menu items with nothing behind them in this build? | Yes: DS-2, FE-1 | A: hide them, with per-tab choices below |
| P-03 | Can one space hold both a Scrum and a Kanban board? | Yes: BE-0 schema, DS-2 | A: yes; the tabs follow the selected board |
| P-04 | Which "should" and unassigned requirements join this build? | Yes: scope baseline | See the table in P-04 |
| P-05 | Are in-app notifications part of this build? | No: needed before BE-5 | A: yes, in-app only |
| P-06 | Which category does each status belong to? | No: needed before BE-3 seed | B: adjusted list |
| P-07 | What does "done" mean when status category and last column disagree? | No: needed before BE-6 | A: each has its own defined use |
| P-08 | What are the team's real workflow and board columns? | No: needed before BE-8 seed | A: PO supplies them |
| P-09 | Does an open sub-task block sprint completion in every case? | No: needed before BE-11 | B: only under a completed parent |
| P-10 | Does iJIRA replace Jira, or run alongside it? What is the end of Phase 2 for? | No: needed before Phase 2 exit | B: alongside, as a pilot |
| P-11 | Hosting, and SSO for all users? | No: needed before deployment | C: stay portable; decide before the pilot |
| P-12 | Which non-functional targets apply to this build? | No: needed before BE-6 | B: see below |
| P-13 | Do we build user groups? | No: needed before BE-9 | B: minimal site groups |
| P-14 | Who can see a space they are not a member of? | No: needed before BE-2 | A: members only |
| P-15 | Are seed data names real or fictional? | No: needed before BE-8 | A: fictional |
| P-16 | Is the name "iJIRA" cleared with Integra legal? | No | A: ask legal; keep the name in one setting |

### P-01. Visual reference for "exactly like Jira"
The spec requires a match to Jira Cloud's layout, labels and density and requires tokens to be confirmed against a live screen, but the team has no access to the site or to the recorded walkthrough listed as a source.
- A. Give the designer and tester read access to the live site.
- B. PO supplies screenshots of the 10 main screens plus the walkthrough recording. **Recommended.**
- C. Work from the spec and Atlassian's public documentation only, and accept more correction rounds in the side-by-side review.

Interim: none for fidelity work; DS-0 and DS-1 can start.

### P-02. Tabs and menu items with nothing behind them
SP-05, NV-01, NV-02 and the work-item view name items that are undefined in the spec or belong to later phases.
- A. Hide them until they exist; layout otherwise matches Jira. **Recommended.**
- B. Show them disabled with a "Coming later" tooltip, closer to Jira's layout but with visible dead ends.
- C. Build minimal versions.

Item-by-item recommendation under A:

| Item | Spec status | Recommendation |
|------|-------------|----------------|
| Summary tab | Described, no ID, no phase | Build (Phase 1) |
| Backlog, Active sprints, Kanban board, Releases, Components tabs | Covered | Build |
| List tab | Named only, no description | Build in Phase 2, reusing the search results list scoped to the space |
| Timeline tab | Named only (start date field "used by the Timeline") | Backlog; keep the start date field |
| Calendar tab | Named only | Backlog |
| Forms tab | Named only; the only related need is the dashboard's Raise ticket form, which D-05 excludes | Backlog |
| Reports tab | Phase 3 | Hide |
| Development tab; Automation, Notifications and Development tools settings pages; Automation panel on the item | Phase 4 | Hide |
| Dashboards in sidebar | RP-04, no phase | Hide |
| Plans in sidebar | Named only, never specified | Hide; PO to say what it should be, if anything |
| App switcher | Only iJIRA exists | Hide |
| Help icon | No content defined | Hide |
| "Improve" on the item view; "feedback" on the board toolbar | "Improve" reads as Jira's AI feature, and AI is out of scope | Omit |
| Sprint and backlog insights toggles | Content undefined; reporting in nature | Hide |

### P-03. Both board types in one space
JIP page 1 says a space can have a Scrum board and a Kanban board, and SP-04 allows any number of boards, but SP-01, SP-05, KB-01 and section 14 treat type as a property of the space, and the draft schema copies that.
- A. Yes. The space template only picks the first board, and the tabs follow the board selected. **Recommended, since it is how the team works.**
- B. No. One type per space; teams needing both make two spaces.

Consequence of A: during Phase 1 only Kanban boards exist. A Scrum-template space must wait until Phase 2 or be disabled in Phase 1.

### P-04. "Should" items and requirements in no phase
The spec's phase list omits these, except where noted.

| Item | Spec | Options | Recommendation |
|------|------|---------|----------------|
| TT-08 My timesheet | should | In / backlog | **In, last in Phase 2.** JIP calls daily logging essential. |
| IN-03 Linked pages | must, no phase | In / backlog | **In Phase 2.** Small, and JIP confirms use. |
| US-01 Entra SSO | should, but also listed as a Security NFR | See P-11 | Backlog for now |
| US-08 Item security levels | should | In / backlog | Backlog; no JIP evidence of use |
| SE-05 Filter subscriptions | should | Backlog / Phase 4 | Backlog; needs email (Phase 4) |
| RP-04 Dashboards, gadgets | must, no phase | Phase 3 / later | Phase 3 |
| Item export to Word, XML; Print | must, no phase (Excel is Phase 3) | In / backlog | Print in; Word and XML to backlog |
| Results export to Excel in SE-02 | Phase 3 by the list | Phase 3 / early | Phase 3; CSV ships in Phase 2 |

### P-05. In-app notifications
WI-07 says @mentions notify and the top bar has a bell, but Phase 4 only names "notifications (email and Teams)", so NT-01 has no clear phase.
- A. Build NT-01 in-app (mention, assigned, watched-item events) at the end of Phase 1; email and Teams stay in Phase 4. **Recommended.**
- B. Defer all to Phase 4. @mentions insert a link and notify nobody until then.

### P-06. Status categories
Spec section 7 asks for confirmation "especially for Hold and the review statuses". The placement matters more than it looks: entering a Done-category status sets the resolution, so QA Pass and UAT Pass would show as resolved and then reopen when the ticket moves on to UAT or release.
- A. Use the spec's list unchanged.
- B. Spec list with these changes. **Recommended, subject to team confirmation:** QA Pass and UAT Pass move to In Progress; Bug Fixing, QA Fail, UAT Fail and SME Analysis move to In Progress, since work is active and SME Fail and Analysis already sit there. Hold, the review statuses and the rest stay as listed.
- C. The team supplies its own list.

Interim: seed the spec's list. The categories are data and can change later, but resolution and reports will follow them.

### P-07. What "done" means
WF-01 says every report and board decides "done" from the status category, never the name, while WF-11 and SC-16 say an item is complete only in the board's last column.
- A. Each has a defined use. Last column decides sprint completion, the green tick and (later) sprint reports. Category decides resolution, lozenge colour, struck-through keys, epic progress bars and the overdue state. **Recommended; this is how I understand Jira behaves.**
- B. Category only, overriding WF-11, SC-16 and the WF-08/11 acceptance test.
- C. Last column only, overriding WF-01.

### P-08. Real workflow and board columns
The spec lists statuses but no transitions, no status-to-column mapping and no default for new spaces; JIP only gives a rough flow, "To Do → In Progress → Development → QA, then review, client testing and release".
- A. PO or the team supplies the transitions and the column mapping (a screenshot of the board settings is enough). **Recommended.**
- B. The designer proposes them from JIP and the PO approves.

Also needed: does a new space default to the simple To Do / In Progress / Done workflow with "allow all" (recommended), or to the team's full workflow? Do bugs follow a different workflow from stories?

### P-09. Open sub-tasks and sprint completion
SC-16 and its acceptance test block completion while any sub-task is open, but SC-15 moves unfinished items onward, so a sprint with an unfinished story with open sub-tasks could not complete until someone closed those sub-tasks.
- A. Literal: any open sub-task blocks.
- B. Block only when a sub-task is open under a parent in the last column; open sub-tasks of unfinished parents move with their parent. **Recommended; I understand this to be Jira's behaviour, to be checked against the live site. The acceptance test would be reworded.**

### P-10. Replace Jira or run alongside
Phase 1 and 2 ship no importer and no REST API (both Phase 4), so at the end of this build iJIRA cannot take in Jira's data, and the team's dashboard, which reads from Jira, cannot read iJIRA.
- A. Replace Jira at the end of Phase 2 (would need the importer and API moved forward, and the dashboard rebuilt or lost).
- B. Run alongside: the end of Phase 2 is a demo and pilot on seed or new data; the cut-over waits for Phase 4. No two-way sync. **Recommended.**
- C. Run alongside with two-way sync (large; not recommended).

### P-11. Hosting and SSO
The spec leaves open Integra's servers versus a cloud tenant, and whether Entra SSO applies to all users. Security NFR requires SSO, while US-01 marks it "should".
- A. Integra's servers.
- B. Integra's cloud tenant.
- C. Build containerised and portable now, with password sign-in behind a replaceable auth module; choose hosting before the pilot. **Recommended.** SSO would then become the first item after Phase 2, or join the pilot if policy requires it.

Also: does anyone (contractors, for example) lack an Entra account? If so, passwords stay alongside SSO.

### P-12. Non-functional targets for this build
Section 15 has no phase, and some targets cost real time.
- A. All of section 15 applies now.
- B. Apply now: security (minus SSO), audit logging, time zones, resource-file strings, keyboard shortcuts, WCAG 2.1 AA, browsers and tablet, live updates within 5 s, and the response-time targets tested at 100,000 items. Defer: proof at full scale (250,000 items, 2 million work logs, 500 users), backups, and 3-year retention, which are hosting matters (P-11). **Recommended.**
- C. Treat non-functional targets as Phase 3 or later. Not recommended: accessibility and live updates are costly to retrofit.

### P-13. User groups
SE-03 has `membersOf("group")`, SE-04 shares filters with a group, and NT-02 notifies groups, but no section defines groups or how they are managed.
- A. No groups: drop `membersOf` and group sharing for now.
- B. Minimal: site admins create named groups and add users. **Recommended.**

### P-14. Space visibility
US-07 gives Browse space to roles but does not say whether non-members can see a space, while "More spaces" opens a "full" directory.
- A. Members only; the directory lists what you can browse; site admins see all. **Recommended; matches JIP's "only their own spaces".**
- B. Everyone can browse every space read-only unless it is made private.

### P-15. Seed data
JIP gives no customer, delivery unit or severity values, and the spec gives no option lists for Number of Cycles and others. Also unknown: what PTB stands for.
- A. Fictional people and customers; realistic behaviour from JIP. **Recommended; real data can arrive via the importer.**
- B. PO supplies real option lists now; people stay fictional.

Interim: A. Field names stay exactly as in WI-03. Please also confirm whether "Customer" and "Customer (Single)" are both really needed.

### P-16. Product name
The name iJIRA contains Atlassian's trademark, and the spec asks the team to copy Jira's look while avoiding its marks.
- A. Get a quick opinion from Integra legal; keep the name in a single setting so a rename is cheap. **Recommended.**
- B. Accept the risk as internal use.
- C. Rename now.

## Inputs requested from the PO (not decisions)
- The Integra logo in vector or high resolution. The current one was cropped from the spec PDF.
- *Jira: Overview* and the walkthrough recording, listed as spec sources but not supplied.
- A named reviewer for the side-by-side review in spec section 16.

## Assumptions the PO may overrule
See PLAN.md section 8.
