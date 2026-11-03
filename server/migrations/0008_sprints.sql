-- BE-11. Sprints (SC-02 to SC-09, SC-15 to SC-17).

-- A-12: parallel sprints are a site setting, on by default because the team uses them.
INSERT INTO site_settings (key, value) VALUES ('parallel_sprints', 'true');

-- An item is in one open sprint at a time, which keeps "the sprint of an item" unambiguous.
-- Closed sprints keep every row (SC-17); an open sprint's rows have removed_at null.
CREATE UNIQUE INDEX sprint_items_one_current ON sprint_items(sprint_id, work_item_id) WHERE removed_at IS NULL;
CREATE INDEX sprints_deleted ON sprints(board_id) WHERE deleted_at IS NULL;
