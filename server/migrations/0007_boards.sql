-- BE-6. P-37: a deleted board gives its name back; names are unique within a space, ignoring case.
CREATE UNIQUE INDEX boards_name_uniq ON boards (space_id, lower(name)) WHERE deleted_at IS NULL;
