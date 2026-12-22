-- P-93: follow Integra's Jira. A space's Administrator role no longer deletes work items or edits other people's work logs; the site admin does.
-- Only roles named Administrator are changed. Custom roles keep whatever they were given. New spaces get the same defaults from DEFAULT_GRANTS.
DELETE FROM space_permissions sp
USING space_roles r
WHERE sp.role_id = r.id
  AND r.name = 'Administrator'
  AND sp.permission IN ('delete_items', 'edit_all_worklogs');
