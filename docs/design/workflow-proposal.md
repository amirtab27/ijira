# Workflow proposal for PO approval (DS-5P)

Status: **Rejected for now by the PO (P-22). Unapproved reference only: do not build or seed from it.** The team confirms its real setup later (P-23). Prepared by the designer, 2026-11-01.

## 1. What you're being asked to approve

**Terms.** A *status* is where a work item is, such as QA Review. A *transition* is an allowed move from one status to another. A *workflow* is a set of statuses and transitions. A *column* is a vertical lane on a board, and one column can hold several statuses.

| # | Decision | Recommendation | Section |
|---|----------|----------------|---------|
| 1 | The path work follows, and its transitions | As drawn in section 3 and listed in section 6 | 3, 6 |
| 2 | Which statuses sit in which columns | 7 columns on the Scrum board; 3 on the Kanban board | 4 |
| 3 | Which statuses count as the last column, and so complete a sprint | From UAT Pass onward | 5 |
| 4 | Do bugs follow a different workflow? | Yes: one shared bug workflow for Bug, UAT-Bug and PROD-Bug | 7 |
| 5 | What do Epic, Task and Sub-task follow? | A short, simple workflow | 8 |
| 6 | Where does Hold sit? | In the To Do column | 9 |
| 7 | Do cards show their status? | Yes, whenever a column holds several statuses | 9 |
| 8 | Do we restrict moves by role at the start? | No | 9 |

## 2. What this rests on, and its limit

**Most of this is inference, and the team should check it.** JIP gives the rough route and names seven statuses. It doesn't say what the other statuses mean or how they connect. No one has seen the team's real board (P-01).

| JIP says | Where | What it drove here |
|----------|-------|--------------------|
| "A ticket roughly goes To Do → In Progress → Development → QA, and then on to review, client testing and release." | p. 2 | The order of the whole path, and the column names |
| Names Dev In Progress, QA Review, QA Pass, SME Review, Ready for UAT, Deployed and Hold | p. 2 | These seven are placed with more confidence |
| "Each column can hold several statuses, and the team decides which ones go where." | p. 2 | Columns group statuses by stage |
| Workflows are "much longer in practice, with steps for development, QA, review, client testing and release. Board columns hold several statuses each" | p. 5 | Same |
| Kanban: "A ticket comes in, someone picks it up, and it's done", with "the same To Do, In Progress and Done columns" | p. 3 | The Kanban columns; the simple workflow |
| Sprints are "usually a week" | p. 1 | The last-column reasoning |
| "Bugs are also split by where they were found" | p. 5 | The bug question. JIP doesn't describe a separate bug path |
| Status tells the dashboard "what's on hold or at risk" | p. 4 | Hold must stay a distinct status |

The spec adds one useful clue: its original category list "follow[s] how these statuses are placed on the team's current board" (section 7). It puts QA Fail, UAT Fail and Bug Fixing together on the To Do side, and QA Pass and UAT Pass on the Done side. So failed work seems to go back to developers, and the current board may count passes as done. Both are used below.

The status categories are those of P-06 (subject to team confirmation), and every one of the 27 statuses is used. **Categories don't change with this proposal.** They decide colours and progress only (P-07).

## 3. The path, in plain words

**Stories and Dev Tasks ("Delivery" workflow):**

```
To Do ─> Selected for Development ─> In Progress ─> (Analysis <─> SME Analysis)
                                                          │
                                                          v
QA In Progress <─ Code Review <─ Dev In Progress <─ Ready for Development
      │                 ^
      v                 │
  QA Review             │ fix goes back through review
      │                 │
      ├─ fail ─> QA Fail ─> Bug Fixing
      v                         ^
   QA Pass                      │ SME Fail and UAT Fail also come here
      │
      v
  SME Review ─> Ready for UAT ─> In UAT ─> UAT In Progress ─> UAT Pass
                                                                 │
                                                                 v
                                    Closed <─ Deployed <─ Ready for Release
```

**Bugs ("Bug" workflow)** are shorter. They start at Open, go straight to fixing, and then join the same QA, client testing and release steps:

```
Open ─> Bug Fixing ─> Code Review ─> QA In Progress ─> QA Review ─> QA Pass
                                                                       │
    usually, through client testing:                                   │
    Ready for UAT ─> In UAT ─> UAT In Progress ─> UAT Pass  <──────────┤
                                                     │                 │
                                                     v                 │
    urgent fix, skipping client testing:     Ready for Release  <──────┤
                                                     │                 │
                                                     v                 v
                                          Deployed ─> Closed         Done (no release needed)
```

**Epics, Tasks and Sub-tasks ("Simple" workflow):** To Do, In Progress, Done, with Hold, and any of these can move to any other.

**Three rules in every workflow:**
- **Failing returns to the fixers.** QA Fail, SME Fail and UAT Fail lead to Bug Fixing, then back through Code Review.
- **Hold from anywhere.** Any item can be paused. Resuming needs a chosen status, since the spec's transitions have no "return to where it was".
- **Cancel from anywhere.** A move to Closed, asking for Won't Do or Duplicate (A-09).

## 4. Board columns

**Scrum board: seven columns.** Read left to right, they follow JIP's route.

| Column | Statuses | JIP stage |
|--------|----------|-----------|
| **To Do** | To Do, Open, Re-Opened, Selected for Development, Hold | To Do |
| **In Progress** | In Progress, Analysis, SME Analysis | In Progress |
| **Development** | Ready for Development, Dev In Progress, Code Review, Bug Fixing, QA Fail, SME Fail, UAT Fail | Development |
| **QA** | QA In Progress, QA Review | QA |
| **Review** | QA Pass, SME Review | Review |
| **UAT** | Ready for UAT, In UAT, UAT In Progress | Client testing |
| **Done** (last column) | UAT Pass, Ready for Release, Deployed, Done, Closed | Release |

Why the less obvious placements:
- **The three Fail statuses sit in Development.** A failed item is now waiting on a developer, so it should count towards that column's load. This matches the spec's clue above.
- **QA Pass sits in Review.** It has left QA and is waiting for the next step.
- **A card's column and lozenge colour can look at odds.** A Ready for Release card has a blue lozenge and a green tick. P-07 expects this: the tick comes from the column, the colour from the category.

**Kanban board: three columns,** as JIP and KB-03 describe.

| Column | Statuses |
|--------|----------|
| **To Do** | To Do, Open, Re-Opened, Selected for Development, Hold |
| **In Progress** | All 19 statuses in the In Progress category |
| **Done** (last column) | Done, Deployed, Closed |

Kanban's Done holds only final statuses, because its Release action (KB-06) takes everything in the last column into a released version. An item at UAT Pass must not be swept into a release, so it counts as complete on one board and not on the other. P-07 allows this, as the last column belongs to each board.

**New spaces** keep the plain default from P-08: To Do, In Progress, Done, allow-all. This proposal applies only to the team's workflow and seed data.

**Phase 1 note.** Scrum boards arrive in Phase 2. To test multi-status columns earlier, the Phase 1 seed could hold a second Kanban board using the seven-column layout (SP-04 already needs two boards with different filters). This is a suggestion for BE-8, with no effect on the proposal itself.

## 5. Decision: which statuses are in the last column?

The last column decides sprint completion and the green tick (P-07). Sprints are usually a week, and client testing may not fit inside one. This is the choice with the most effect on the team's daily numbers.

| Option | Last column holds | Good | Bad |
|--------|-------------------|------|-----|
| **A. Only finished** | Done, Deployed, Closed (adds a "Release" column for UAT Pass and Ready for Release) | Tick always means finished. Tick and resolution always agree | Work waiting only on a release date rolls into the next sprint, sometimes many times |
| **B. Client accepted** *(recommended)* | UAT Pass, Ready for Release, Done, Deployed, Closed | Client acceptance completes the work. Cards only ever move right. Shows the P-07 split with a clear reason | Work still waiting on the client rolls over. After the sprint closes, items waiting for release have no place on the Scrum board, so they need a saved filter or Kanban board |
| **C. As the current board seems to be** | QA Pass, UAT Pass, Done, Deployed, Closed | Closest to the spec's clue. Fewest rollovers | A card ticked at QA Pass then moves left, out of Done, to continue. After the sprint closes, work with all of client testing still ahead has no place on the Scrum board |

**Why B:** it's the earliest point where the team's own work is truly finished and nothing further can send it back in the normal path. C's left-moving cards are confusing, and A understates work the team has completed.

**Check with the team first:** does client testing usually finish within the sprint? If not, the column boundary needs another look. It's a board setting, so it can change later with no data change (WF-08).

**Related open items.** This answer affects P-19 (sub-tasks) and P-20 (what "completed" means elsewhere). If P-20 is answered "last column", the Summary tab counts would include UAT Pass items. The PM's recommendation, final status, wouldn't.

## 6. Transitions

"Basis" says how firm each row is: **JIP** means stated in JIP's route; **Name** means inferred from status names, for the team to confirm; **Design** means the designer's proposal to make the flow work.

### 6.1 Delivery workflow (Story, Dev Task). Starts at To Do.

| From | To | Button text | Basis |
|------|----|-------------|-------|
| To Do | Selected for Development | Select for development | Name |
| To Do | In Progress | Start | JIP |
| Selected for Development | In Progress | Start | JIP |
| In Progress | Analysis | Analyze | Name |
| In Progress | Ready for Development | Ready for development | JIP |
| Analysis | SME Analysis | Send to SME | Name |
| Analysis | Ready for Development | Ready for development | Name |
| SME Analysis | Analysis | Return to analysis | Name |
| SME Analysis | Ready for Development | Ready for development | Name |
| Ready for Development | Dev In Progress | Start development | JIP |
| Dev In Progress | Code Review | Send to code review | Name |
| Code Review | Dev In Progress | Request changes | Name |
| Code Review | QA In Progress | Send to QA | JIP |
| QA In Progress | QA Review | Send to QA review | JIP |
| QA In Progress | QA Fail | Fail QA | Name |
| QA Review | QA Pass | Pass QA | JIP |
| QA Review | QA Fail | Fail QA | Name |
| QA Review | QA In Progress | Return to QA | Name |
| QA Fail | Bug Fixing | Start fixing | Name |
| Bug Fixing | Code Review | Send to code review | Name |
| QA Pass | SME Review | Send to SME review | JIP |
| QA Pass | Ready for UAT | Skip SME, ready for UAT | Design |
| QA Pass | Ready for Release | Skip UAT, ready for release | Design |
| QA Pass | Done | Complete, no release | Design |
| SME Review | Ready for UAT | Ready for UAT | JIP |
| SME Review | SME Fail | Fail SME review | Name |
| SME Fail | Bug Fixing | Start fixing | Name |
| Ready for UAT | In UAT | Move to UAT | JIP |
| In UAT | UAT In Progress | Start UAT | Name |
| UAT In Progress | UAT Pass | Pass UAT | JIP |
| UAT In Progress | UAT Fail | Fail UAT | Name |
| UAT Fail | Bug Fixing | Start fixing | Name |
| UAT Pass | Ready for Release | Ready for release | JIP |
| Ready for Release | Deployed | Deploy | JIP |
| Deployed | Closed | Close | Name |
| Done | Re-Opened | Reopen | Name |
| Deployed | Re-Opened | Reopen | Name |
| Closed | Re-Opened | Reopen | Name |
| Re-Opened | Ready for Development | Ready for development | Name |
| Re-Opened | Bug Fixing | Start fixing | Design |
| Hold | To Do | Resume | Design |
| Hold | In Progress | Resume | Design |
| Hold | Analysis | Resume | Design |
| Hold | Dev In Progress | Resume | Design |
| Hold | QA In Progress | Resume | Design |
| Hold | SME Review | Resume | Design |
| Hold | UAT In Progress | Resume | Design |
| Hold | Ready for Release | Resume | Design |

### 6.2 Bug workflow (Bug, UAT-Bug, PROD-Bug). Starts at Open. Only if option B in section 7 is chosen.

| From | To | Button text | Basis |
|------|----|-------------|-------|
| Open | Bug Fixing | Start fixing | Name |
| Bug Fixing | Code Review | Send to code review | Name |
| Code Review | Bug Fixing | Request changes | Name |
| Code Review | QA In Progress | Send to QA | JIP |
| QA In Progress | QA Review | Send to QA review | JIP |
| QA In Progress | QA Fail | Fail QA | Name |
| QA Review | QA Pass | Pass QA | JIP |
| QA Review | QA Fail | Fail QA | Name |
| QA Review | QA In Progress | Return to QA | Name |
| QA Fail | Bug Fixing | Start fixing | Name |
| QA Pass | Ready for UAT | Ready for UAT | JIP |
| QA Pass | Ready for Release | Skip UAT, ready for release | Design |
| QA Pass | Done | Complete, no release | Design |
| Ready for UAT | In UAT | Move to UAT | JIP |
| In UAT | UAT In Progress | Start UAT | Name |
| UAT In Progress | UAT Pass | Pass UAT | JIP |
| UAT In Progress | UAT Fail | Fail UAT | Name |
| UAT Fail | Bug Fixing | Start fixing | Name |
| UAT Pass | Ready for Release | Ready for release | JIP |
| Ready for Release | Deployed | Deploy | JIP |
| Deployed | Closed | Close | Name |
| Done | Re-Opened | Reopen | Name |
| Deployed | Re-Opened | Reopen | Name |
| Closed | Re-Opened | Reopen | Name |
| Re-Opened | Bug Fixing | Start fixing | Name |
| Hold | Open | Resume | Design |
| Hold | Bug Fixing | Resume | Design |
| Hold | QA In Progress | Resume | Design |
| Hold | UAT In Progress | Resume | Design |
| Hold | Ready for Release | Resume | Design |

UAT-Bug follows the same path as a Bug. PROD-Bug would normally use "Skip UAT" for an urgent fix. The workflow offers both moves, and people choose.

### 6.3 Simple workflow (Epic, Task, Sub-task). Starts at To Do.

To Do, In Progress, Hold and Done are all set to "Allow all" (WF-05), so an item can move between any of them. Moving to Done sets resolution; moving out clears it (assuming P-21 sub-question 3 is answered yes).

### 6.4 In all three workflows

| Move | From | Button text | Details |
|------|------|-------------|---------|
| To Hold | Any status | Put on hold | WF-05 "Allow all". |
| To Closed | Any status | Cancel | WF-05 "Allow all". Asks for the resolution, Won't Do or Duplicate (A-09). The normal route to Closed is Deployed to Closed, which sets Done |

### 6.5 Effects on other work

- **BE-3 needs:** one "Allow all" transition into Closed that limits Resolution to Won't Do or Duplicate. Normal entry sets Done automatically.
- **Resolution** is set on entering Done, Deployed or Closed, and not at QA Pass or UAT Pass (P-07). Deployed to Closed keeps the first resolved time, if P-21 sub-question 4 is answered as recommended.
- **Reopen** clears resolution, if P-21 sub-question 3 is answered as recommended.

## 7. Decision: do bugs follow a different workflow?

**JIP doesn't answer this directly.** It says only that bugs are split by where they were found (p. 5) and that they feed the dashboard's defect counts (p. 4). The case below rests on status names.

One thing weakens the obvious argument. Bug Fixing looks bug-only, but the spec groups it with QA Fail and UAT Fail. It's more likely the step any failed item goes through, so this proposal uses it for stories too.

| Option | What it means | Good | Bad |
|--------|---------------|------|-----|
| **A. One workflow for everything** | Bugs share the Delivery workflow | One diagram to learn and maintain | All start at To Do, so Open has no clear use. Bugs are offered analysis and development steps that don't apply, so the status menu is longer |
| **B. One shared bug workflow** *(recommended)* | Bug, UAT-Bug and PROD-Bug use the Bug workflow | Bugs start at Open and go straight to fixing. The menus show only sensible moves. Open and Re-Opened get a clear meaning | Two workflows to maintain |
| **C. A workflow per bug type** | Three bug workflows | PROD-Bug could be forced to skip UAT, and UAT-Bug forced to go back to UAT | Three workflows, mostly identical. Nothing in JIP asks for this |

**Why B:** it's the smallest step that makes the status menu fit how a bug is really handled. The columns don't change, since columns hold statuses, not workflows. It can also be changed later: WF-06 migrates items when a workflow changes.

**Check with the team:** do bugs ever need SME analysis or SME review? Option B leaves those out, because JIP links SME to no bug step.

## 8. Decision: Epic, Task and Sub-task

The spec needs every work type to have a workflow, and the brief for this proposal didn't cover these three.

**Recommendation: the Simple workflow.**
- **Epic:** it's a container, and its progress comes from its children.
- **Sub-task:** the full path on each small piece of work would be heavy. Its parent carries the QA and UAT path.
- **Task:** this matches JIP's Kanban description: "comes in, someone picks it up, and it's done".

**The catch:** a Task can't go through QA. Work that needs QA would be raised as a Dev Task or Story. **Alternative:** Task uses Delivery, and quick requests need their own type.

**Effect on P-09 and P-19:** a sub-task's Done status is in the last column on both boards, so it stops blocking sprint completion under any option in P-19.

## 9. Smaller decisions

| Question | Options | Recommendation |
|----------|---------|----------------|
| **Where does Hold sit?** | A: in To Do. B: its own "On Hold" column | **A.** It matches its P-06 category and the spec's clue, and it needs no extra column. The catch: a paused QA item appears back at the far left. Card status (next row) makes that clear |
| **Do cards show status?** SC-12 doesn't list status on a card, so in a column of 7 statuses you can't tell them apart. | A: as the spec, using a card-layout field only (SC-19, Phase 2, Scrum settings). B: show a status lozenge on the card when its column holds more than one status | **B.** A small addition to SC-12, needed in Phase 1 too, when Kanban's In Progress column holds 19 statuses. Affects DS-6 |
| **Restrict moves by role?** For example, only QA can pass QA. WF-04 supports this. | A: no restriction at the start. B: restrict from day one | **A.** Roles for the team are examples only in the spec, and JIP doesn't describe restrictions. The Transition permission still applies (US-07). Add restrictions in the pilot if needed |
| **Require a comment on Fail moves?** | A: no. B: yes | **A** for now. JIP's explanations happen in the dashboard, which is out of this build (D-05) |

## 10. Questions for the team

These go with the P-06 confirmation. Any answer may change a "Name" row in section 6.

1. **In UAT and UAT In Progress:** what's the difference? We assumed In UAT means handed to the client, and UAT In Progress means the client is testing. If they're the same, one could stop being used.
2. **To Do and Open:** we assumed To Do is planned work and Open is a reported bug. Is that right?
3. **In Progress and Dev In Progress:** JIP lists In Progress before Development. We read it as "picked up, not yet being built". Does it mean something else?
4. **Selected for Development and Ready for Development:** we assumed the first is "committed" and the second is "analysis finished".
5. **Analysis and SME Analysis:** do they come before development, as we placed them?
6. **QA Review and SME Review:** who does each, and is the order QA and then SME correct?
7. **Done, Deployed and Closed:** when is each used? We assumed Done means no release needed, Deployed means released, and Closed follows Deployed or marks a cancelled item.
8. **Bug Fixing:** do stories use it after a failed test, or only bugs?
9. **Client testing:** does it usually finish in the sprint? (See section 5.)
