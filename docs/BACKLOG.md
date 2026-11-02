# iJIRA backlog: after this build

This build is Phases 1 and 2 (DECISIONS.md D-02). Items marked "pending" go here only if the PO confirms it (P-xx in DECISIONS.md).

## Phase 3: Reports (spec section 16)
- RP-01 Reports tab summary view
- RP-02 Scrum reports: burndown, burnup, sprint report, velocity, epic burndown, release burndown, version report
- RP-03 Kanban and general reports: cumulative flow, control chart, created vs resolved, average age, time tracking, user workload, pie chart
- RP-05 Every chart segment links to its work items (phase inferred)
- RP-04 Dashboards and gadgets (no phase in the spec; pending P-04, recommended here)
- Excel export: search results (SE-02) and item export
- "Completed sprints" list in board reports (SC-17). This build stores the data.
- Burndown use of working days (SC-21). This build stores the settings.
- Side-by-side review of the reports screen, the tenth of the 10 main screens

Phase 2 must record what these need: sprint membership history, status change history, work logs.

## Phase 4: Connect and automate (spec section 16)
- NT-02, NT-03 Email notifications, schemes, batching, per-user opt-out
- NT-04 Microsoft Teams notifications (should)
- NT-01 In-app notifications, only if the PO defers them (P-05)
- AU-01 to AU-03 Automation rule builder, execution logs, built-in rules
- IN-01, IN-02 Git integration, Development panel and tab
- IN-04 Jira importer. Requires a decision on P-10.
- IN-05 REST API with token authentication. The future dashboard depends on it.
- Dark theme (should). Tokens in this build are structured to allow it.
- Space settings pages: Notifications, Automation, Development tools

## Planned future phase: team dashboard (D-05)
The team's internal dashboard, from JIP pages 3 and 4, is out of this build.
- Resource: hours per person against capacity, with pass, warning and fail flags
- Exception: explanations for overruns and bugs, approved by the scrum master
- RAG status per client or product line (effort, defects, on-time)
- Raise ticket form that creates a Kanban ticket
- Role-based views, and filters for space, customer, delivery unit, epic and sprint

This build keeps the data it needs: work logs, estimates, due dates, the US-03 weekly capacity field, and the custom fields. The existing dashboard reads from Jira, so it cannot read iJIRA until IN-05 exists or it is rebuilt (P-10).

## "Should" items and spec gaps, with no phase (pending P-02 and P-04)
- US-01 Entra ID SSO (also pending P-11)
- US-08 Work-item security levels
- SE-05 Filter subscriptions (needs email, so not before Phase 4)
- SP-05 tabs: Timeline, Calendar, Forms
- NV-02 Plans (never specified)
- Item export to Word and XML

## Outside version 1 (spec section 1)
Jira Service Management portals and SLAs, Jira Product Discovery, the Marketplace and third-party apps, AI assistants and agents, mobile apps.

## Operational, follows hosting (P-11, P-12)
Daily backups kept 30 days, quarterly restore test, 3-year audit retention enforcement, HTTPS deployment, proof at full scale (250,000 items, 2 million work logs, 500 users). OpenSearch and Redis are only needed if scale tests show it.
