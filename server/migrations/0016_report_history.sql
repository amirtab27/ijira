-- BE-16 (P-68, P-70). Reports replay history, so history must say which rows a change was about, not only their names:
-- a renamed status or version, or a moved epic, would otherwise leave old entries that no longer match anything.
-- old_refs / new_refs hold the ids behind old_value / new_value for the fields reports replay:
--   status (status ids), fix_versions and affects_versions (version ids), parent (work item id).
ALTER TABLE history ADD COLUMN old_refs int[], ADD COLUMN new_refs int[];

-- Backfill from names, which is exact for every row whose status or version still has the name it had then.
UPDATE history h SET
  old_refs = (SELECT array_agg(s.id) FROM statuses s WHERE s.name = h.old_value),
  new_refs = (SELECT array_agg(s.id) FROM statuses s WHERE s.name = h.new_value)
WHERE h.field = 'status';

UPDATE history h SET
  old_refs = coalesce((SELECT array_agg(v.id) FROM versions v JOIN work_items w ON w.id = h.work_item_id WHERE v.space_id = w.space_id AND v.name = ANY(string_to_array(h.old_value, ', '))), '{}'),
  new_refs = coalesce((SELECT array_agg(v.id) FROM versions v JOIN work_items w ON w.id = h.work_item_id WHERE v.space_id = w.space_id AND v.name = ANY(string_to_array(h.new_value, ', '))), '{}')
WHERE h.field IN ('fix_versions', 'affects_versions');

UPDATE history h SET
  old_refs = (SELECT array_agg(p.id) FROM work_items p WHERE p.key = h.old_value),
  new_refs = (SELECT array_agg(p.id) FROM work_items p WHERE p.key = h.new_value)
WHERE h.field = 'parent';

CREATE INDEX history_field_item ON history (field, work_item_id, changed_at);

-- When a sprint actually started. start_date is the date people chose and can be backdated, so scope added "after the
-- start" cannot be told from scope committed at the start without the real moment.
ALTER TABLE sprints ADD COLUMN started_at timestamptz;
UPDATE sprints sp SET started_at = coalesce(
  (SELECT min(a.created_at) FROM audit_log a WHERE a.action = 'sprint.start' AND a.entity = 'sprint' AND a.entity_id = sp.id::text),
  sp.start_date::timestamp AT TIME ZONE 'UTC')
WHERE sp.state IN ('active', 'closed');
