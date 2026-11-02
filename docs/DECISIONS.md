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
| P-01 | 2026-11-01 | **Visual reference: spec and public documentation only.** No screenshots or recording are coming. The PO accepts more correction rounds. | Token values and layout are best effort from public docs. This limits the side-by-side review (U-SBS). The spec's "confirm against a live Jira screen" cannot be done. |
| P-02 | 2026-11-01 | **Hide items with nothing behind them.** Build Summary now and List in Phase 2. Timeline, Calendar, Forms go to backlog. Reports, Development, Dashboards, Plans, app switcher and help are hidden. Improve and feedback are omitted. | Also hidden: the Notifications, Automation and Development tools settings pages, the item's Automation panel, and insights toggles (accepted per-item list). |
| P-03 | 2026-11-01 | **One space can hold both board types.** Tabs follow the selected board. | Board type belongs to the board. The Scrum template becomes available in Phase 2, when Scrum boards exist. |
| P-04 | 2026-11-01 | **Scope split accepted.** In: TT-08 timesheet (last in Phase 2), IN-03 linked pages (Phase 2), Print. Backlog: US-08, SE-05, US-01 SSO for now, item export to Word and XML. Phase 3: RP-04, Excel export. CSV ships in Phase 2. | |
| P-05 | 2026-11-01 | **NT-01 in-app notifications are in this build.** Email and Teams stay in Phase 4. | Built at the end of Phase 1. |
| P-06 | 2026-11-01 | **Status categories, spec list with changes, subject to team confirmation.** QA Pass, UAT Pass, Bug Fixing, QA Fail, UAT Fail and SME Analysis move to In Progress; the rest as spec. | See the resulting list below. |
| P-07 | 2026-11-01 | **Meaning of done (PO's modified answer).** The last column decides sprint completion and the green tick. Status category decides progress and colors only. Resolution is set only when a ticket enters a final status (Done, Deployed or Closed), not every Done-category status, so tickets at QA Pass or UAT Pass are not marked resolved. | **Deviates from the spec:** changes the "Resolution" field note in section 6 and narrows WF-01. Needs a final-status concept in schema and workflow. Leaves P-17 to P-21 open. |
| P-08 | 2026-11-01 | **Workflow and columns: the designer proposes real transitions and column mapping from JIP's flow; the PO approves before the BE-8 seed.** New spaces default to a simple allow-all workflow. Whether bugs follow a different workflow goes in the designer's proposal for PO approval. | New package DS-5P. |
| P-09 | 2026-11-01 | **Open sub-tasks block sprint completion only under a parent in the last column.** Otherwise sub-tasks move with their parent. | **Deviates from SC-16 and its spec acceptance test**; test reworded in PLAN.md. See P-19. |
| P-10 | 2026-11-01 | **Pilot alongside Jira, no sync.** | Closes the second open question in spec section 16. Cut-over follows Phase 4. |
| P-11 | 2026-11-01 | **Containerised, with password sign-in. Hosting and SSO are decided before the pilot.** | The first open question in spec section 16 is deferred, not closed. |
| P-12 | 2026-11-01 | **NFRs.** Apply now: security (minus SSO), audit logging, time zones, resource-file strings, keyboard shortcuts, WCAG 2.1 AA, browsers and tablet, live updates within 5 s, response-time targets tested at 100,000 items. Deferred: proof at full scale, backups, 3-year retention. | |
| P-13 | 2026-11-01 | **Minimal user groups, managed by site admins.** | Added to the plan as U-GRP. |
| P-14 | 2026-11-01 | **Spaces are visible to members only; site admins see all.** | Also confirms assumption A-04. |
| P-15 | 2026-11-01 | **Fictional seed data.** | Field names stay as in WI-03; option values are placeholders. |
| P-16 | 2026-11-01 | **Keep the iJIRA name in one setting. No legal review needed (PO's modified answer).** | |
| P-G | 2026-11-01 | **Local git approved, no remote.** The orchestrator commits per work package. Agents run sequentially where they touch the same files. | |

### Status categories after P-06 (subject to team confirmation)

| Category | Statuses |
|----------|----------|
| To Do | To Do, Open, Re-Opened, Hold, Selected for Development |
| In Progress | In Progress, Ready for Development, Dev In Progress, Code Review, QA In Progress, QA Review, QA Pass, QA Fail, Ready for UAT, UAT In Progress, UAT Pass, UAT Fail, In UAT, SME Analysis, SME Review, SME Fail, Analysis, Bug Fixing, Ready for Release |
| Done | Done, Deployed, Closed |

## Pending PO decisions

P-01 to P-16 are closed. The items below are new: they are what the P-07 and P-09 answers leave undefined. The recommendations are the PM's only; nothing is decided, and work stops at the named package until each is answered.

| ID | Question | Needed before | Options | PM recommendation |
|----|----------|---------------|---------|-------------------|
| P-17 | **What switches off the overdue warning?** It was "Done category" (A-08), but category now decides progress and colors only. | FE-7 (card design in DS-6) | A: ticket is in a final status. B: ticket is in the last column. C: Done category. | A |
| P-18 | **What strikes through a "done" key (SC-04)?** The spec says "done items", and a strike-through may not count as a color. | DS-7 | A: final status. B: Done category. C: last column. | B |
| P-19 | **What makes a sub-task "open" under P-09?** Last-column status is defined per board, and a sub-task may have no column on it. | BE-11 | A: not in the board's last column. B: not in a final status. C: not in Done category. | A |
| P-20 | **What counts as "completed" outside sprint completion?** Applies to the Summary tab's "work completed" counter and the KB-06 sub-filter's "completed items", and later to reports. Note that the sub-filter also needs a date to count N days from. | BE-6, BE-7 | A: final status, dated by the resolved time. B: last column of the board. C: Done category. | A |
| P-21 | **How does the final-status concept work?** See the sub-questions below. | BE-3 | See below. | See below |

### P-21 sub-questions
1. Is "final" a site-wide mark on a status, or per workflow? *Recommended: site-wide, as statuses are.*
2. Are the three fixed, or can site admins mark others? New statuses default to? *Recommended: admins can mark; default not final.*
3. The spec clears resolution on moving out of Done. Does moving out of a final status clear it? *Recommended: yes.*
4. Moving between final statuses (Deployed to Closed): keep the first resolved time or update it? *Recommended: keep.*
5. WF-04's "set resolution" post-function could set it elsewhere. Should it be limited to final statuses? *Recommended: yes, so P-07's "only" holds.*

Worth knowing: after P-06, the Done category and the final statuses are the same three statuses. They differ only if the team's confirmation changes P-06 or an admin adds a status later. The PO asked for the concept, so it is planned, but this also means P-17, P-18 and P-20 give identical results today between "final status" and "Done category".

## Outstanding inputs and actions (not decisions)
- **Team confirmation of P-06.** Who confirms, and by when? Needed before BE-8 seed.
- **PO approval of the DS-5P workflow proposal.** Needed before BE-8 seed.
- **A named reviewer for the side-by-side review.** With no reference (P-01), the review rests on that person's knowledge of Jira.
- **Integra logo in vector or high resolution.** Not answered; the cropped version stays in use.
- *Jira: Overview*, a spec source. The recording is confirmed as not coming; this document was not mentioned.
- **Hosting and SSO** return before the pilot (P-11).
- **Assumptions in PLAN.md section 8** were not vetoed and stand as the baseline, except A-08, which waits on P-17.
