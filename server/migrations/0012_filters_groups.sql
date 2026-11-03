-- BE-9. SE-04, P-58: saved filters are unique by name per owner; a board may follow one.
CREATE UNIQUE INDEX saved_filters_owner_name_uniq ON saved_filters (owner_id, lower(name)) WHERE deleted_at IS NULL;
CREATE INDEX saved_filters_share_group ON saved_filters (share_group_id) WHERE share_group_id IS NOT NULL;
ALTER TABLE boards ADD COLUMN saved_filter_id int REFERENCES saved_filters(id);
CREATE INDEX boards_saved_filter ON boards (saved_filter_id) WHERE saved_filter_id IS NOT NULL;
