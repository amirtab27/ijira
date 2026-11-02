# Migration mapping (DS-5, critical)

Status: **Ready**. Requirements: WF-06, P-21, P-24; PLAN 5.6, scenario 8. Mockup: `docs/design/mockups/ds4-5.html#migration`. BE-3 contract isn't published yet.

**Best effort (P-01).**

**Opens when:** (a) publishing a workflow with statuses removed that hold items, or (b) changing a work type's workflow in a space, where items sit in statuses the new one lacks. Statuses with no items are never asked about. Modal, 800 px, not dismissed by outside click.

| Part | Spec |
|------|------|
| Title | (a) "Publish {workflow}: move work items". (b) "Change workflow for {type}: move work items" |
| Sentence | "{total} work items are in statuses that won't exist. Choose where each group goes. History records the move." |
| Table | Current status lozenge; Work type; Space (only in case a, when several spaces); Items count; `ArrowRight`; New status (Select*, statuses in the new version) |
| Grouping | One row per status, work type and space. Bulk: above the table, "Set all to" Select † |
| Footer | Cancel; Primary "Move {total} and publish", or "Move {total} and apply" |

**Impact line per row, automatically:** below the Select, in `small`, when the choice crosses the final line.
- From non-final to final: "These get the resolution Done, dated now."
- From final to non-final: "These lose their resolution."
- From final to final: "These keep their first resolved time." (P-21)

Mapping is not a normal transition: **validators, conditions and post-functions don't run**, other than the resolution rule above †.

**Other effects** appear in one message banner at the top, when they apply: "{status} isn't on {board}, so these items leave the board until it's added." (WF-07)

| State | Treatment |
|-------|-----------|
| Loading counts | Skeleton rows; primary disabled |
| Unmapped | On submit: "Choose a status" under each; focus the first |
| Counts changed | Server refuses a stale count: reload the table and banner "Work items changed. Check the new counts." |
| Running | Primary loading, closing blocked. Long runs: "Moving {done} of {total}…" progress bar. All or nothing: failure leaves everything as it was |
| Failure | Error banner, "Nothing was moved. Try again." |
| Success | Close; toast "{total} work items moved." with the workflow published or applied |

**Keyboard.** Tab order down the Selects. Focus starts on the first. Esc asks "Cancel? Nothing has been moved." since mappings would be lost.
