-- BE-10, WI-03. Custom fields: names are unique site-wide ignoring case (deleted fields give theirs back), and a field can carry
-- a description that shows as helper text. Select options live in custom_fields.options as an ordered list of
-- {id, name, disabled}; ids are never reused, so stored values stay valid when options are reordered or disabled.
ALTER TABLE custom_fields DROP CONSTRAINT custom_fields_name_key;
CREATE UNIQUE INDEX custom_fields_name_uniq ON custom_fields (lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE custom_fields ADD COLUMN description text;
CREATE INDEX custom_field_values_field ON custom_field_values (field_id);
CREATE INDEX custom_field_contexts_space ON custom_field_contexts (space_id);
