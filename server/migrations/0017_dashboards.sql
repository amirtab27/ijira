-- BE-17 (RP-04, P-69, P-72, P-73). Personal dashboards of gadgets, shared view-only with one group or one space.
CREATE TABLE dashboards (
  id serial PRIMARY KEY,
  owner_id int NOT NULL REFERENCES users(id),
  name text NOT NULL,
  description text,
  layout text NOT NULL DEFAULT 'two_equal' CHECK (layout IN ('one', 'two_equal', 'two_wide_left', 'two_wide_right', 'three')),
  -- Only the owner's own dashboards can be the default, and one at a time. A new dashboard is never the default (P-73).
  is_default boolean NOT NULL DEFAULT false,
  sharing text NOT NULL DEFAULT 'private' CHECK (sharing IN ('private', 'space', 'group')),
  share_space_id int REFERENCES spaces(id) ON DELETE SET NULL,
  share_group_id int REFERENCES user_groups(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX dashboards_owner_name_uniq ON dashboards (owner_id, lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX dashboards_one_default ON dashboards (owner_id) WHERE is_default AND deleted_at IS NULL;
CREATE INDEX dashboards_share_space ON dashboards (share_space_id) WHERE sharing = 'space' AND deleted_at IS NULL;
CREATE INDEX dashboards_share_group ON dashboards (share_group_id) WHERE sharing = 'group' AND deleted_at IS NULL;

CREATE TABLE dashboard_gadgets (
  id serial PRIMARY KEY,
  dashboard_id int NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('filter_results', 'assigned_to_me', 'sprint_burndown', 'created_vs_resolved', 'pie_chart', 'recent_activity')),
  title text,
  settings jsonb NOT NULL DEFAULT '{}',
  column_index int NOT NULL DEFAULT 0,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dashboard_gadgets_dashboard ON dashboard_gadgets (dashboard_id, column_index, position);

-- "By last viewed" for the sidebar, per person.
CREATE TABLE dashboard_views (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dashboard_id int NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dashboard_id)
);
