-- BE-2, BE-3. P-21 (final flag defaults off), P-22 (default statuses and workflow), P-23, A-09.

ALTER TABLE statuses ALTER COLUMN is_final SET DEFAULT false;

-- Soft-deleted rows must not hold on to a name, and names may not differ by case alone.
ALTER TABLE statuses DROP CONSTRAINT statuses_name_key;
CREATE UNIQUE INDEX statuses_name_uniq ON statuses (lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE space_roles DROP CONSTRAINT space_roles_space_id_name_key;
CREATE UNIQUE INDEX space_roles_name_uniq ON space_roles (space_id, lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE priorities DROP CONSTRAINT priorities_space_id_name_key;
CREATE UNIQUE INDEX priorities_name_uniq ON priorities (space_id, lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE work_types DROP CONSTRAINT work_types_space_id_name_key;
CREATE UNIQUE INDEX work_types_name_uniq ON work_types (space_id, lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE components DROP CONSTRAINT components_space_id_name_key;
CREATE UNIQUE INDEX components_name_uniq ON components (space_id, lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE versions DROP CONSTRAINT versions_space_id_name_key;
CREATE UNIQUE INDEX versions_name_uniq ON versions (space_id, lower(name)) WHERE deleted_at IS NULL;

-- Spaces (DA-06 icon set; default priority for the create dialog).
ALTER TABLE spaces ALTER COLUMN icon SET DEFAULT 'folder-kanban';
ALTER TABLE spaces ADD COLUMN default_priority_id int REFERENCES priorities(id);
ALTER TABLE work_types ADD COLUMN color text NOT NULL DEFAULT 'task';
ALTER TABLE components DROP COLUMN default_assignee_id;
ALTER TABLE components ADD COLUMN default_assignee text NOT NULL DEFAULT 'space_default'
  CHECK (default_assignee IN ('component_lead', 'space_default', 'unassigned'));

-- Workflows are site-wide. version counts publishes (0: never published, so not assignable). The draft is the one
-- shared, unpublished edit, with the version it started from so that a publish since can be detected.
ALTER TABLE workflows
  ADD COLUMN description text,
  ADD COLUMN is_template boolean NOT NULL DEFAULT false,
  ADD COLUMN version int NOT NULL DEFAULT 0,
  ADD COLUMN draft jsonb,
  ADD COLUMN draft_base_version int,
  ADD COLUMN draft_updated_at timestamptz,
  ADD COLUMN draft_updated_by int REFERENCES users(id);
CREATE UNIQUE INDEX workflows_name_uniq ON workflows (lower(name)) WHERE deleted_at IS NULL;

-- Allow-all (WF-05) becomes a transition with no from-status, so it can carry a name and rules like any other.
ALTER TABLE workflow_statuses DROP COLUMN allow_all;
ALTER TABLE workflow_statuses ADD COLUMN layout_x int, ADD COLUMN layout_y int;
CREATE UNIQUE INDEX workflow_statuses_one_initial ON workflow_statuses(workflow_id) WHERE is_initial;
CREATE INDEX workflow_statuses_status ON workflow_statuses(status_id);

-- Several transitions may join one pair, such as two resolution choices into one final status.
ALTER TABLE workflow_transitions DROP CONSTRAINT workflow_transitions_workflow_id_from_status_id_to_status_i_key;
ALTER TABLE workflow_transitions ALTER COLUMN from_status_id DROP NOT NULL;
ALTER TABLE workflow_transitions ADD CONSTRAINT workflow_transitions_not_to_self CHECK (from_status_id <> to_status_id);
CREATE INDEX workflow_transitions_from ON workflow_transitions(workflow_id, from_status_id);

CREATE INDEX work_items_type_status ON work_items(type_id, status_id);
CREATE INDEX work_types_workflow ON work_types(workflow_id);

-- P-22: exactly these three, one per category. P-23: only Done is final.
INSERT INTO statuses (name, category, is_final) VALUES
  ('To Do', 'todo', false),
  ('In Progress', 'in_progress', false),
  ('Done', 'done', true);

-- A-09. The lowest position is what entering a final status sets by default.
INSERT INTO resolutions (name, position) VALUES ('Done', 1), ('Won''t Do', 2), ('Duplicate', 3);

-- P-22: any status to any other. Locked, published, and used by every work type of every new space.
INSERT INTO workflows (name, description, is_template, version)
VALUES ('Default workflow', 'Any status can move to any other. New spaces use it for every work type.', true, 1);
INSERT INTO workflow_statuses (workflow_id, status_id, position, is_initial, layout_x, layout_y)
SELECT w.id, s.id, x.position, x.position = 0, 80 + 240 * x.position, 80
FROM workflows w
JOIN (VALUES ('To Do', 0), ('In Progress', 1), ('Done', 2)) AS x(name, position) ON true
JOIN statuses s ON s.name = x.name
WHERE w.is_template;
INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id, name)
SELECT ws.workflow_id, NULL, ws.status_id, s.name
FROM workflow_statuses ws JOIN statuses s ON s.id = ws.status_id JOIN workflows w ON w.id = ws.workflow_id
WHERE w.is_template ORDER BY ws.position;
