-- PO: a board administrator can add a column, which creates a status and puts it into the board's workflows. Shared workflows
-- are edited only by site admins (P-41) and the seeded default is read-only (P-42), so the system makes a copy owned by the
-- space and edits that. NULL means a shared workflow.
ALTER TABLE workflows ADD COLUMN owner_space_id int REFERENCES spaces(id) ON DELETE SET NULL;
CREATE INDEX workflows_owner_space ON workflows(owner_space_id) WHERE owner_space_id IS NOT NULL;
