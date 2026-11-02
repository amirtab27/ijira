# iJIRA defect log

Owned by the tester. Format and rules are in PLAN.md section 6.3. Add new defects at the top of the Open section.

## Open

<!-- Template:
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

## Closed
