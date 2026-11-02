-- iJIRA schema (spec section 14). Main tables carry created_at / updated_at / created_by / deleted_at.

CREATE TABLE users (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  employee_id text,
  password_hash text,
  sso_id text,
  avatar text,
  time_zone text NOT NULL DEFAULT 'UTC',
  weekly_capacity_hours numeric NOT NULL DEFAULT 40,
  site_role text NOT NULL DEFAULT 'user' CHECK (site_role IN ('admin', 'user')),
  active boolean NOT NULL DEFAULT true,
  last_sign_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE site_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);

CREATE TABLE audit_log (
  id serial PRIMARY KEY,
  actor_id int REFERENCES users(id),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE statuses (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  category text NOT NULL CHECK (category IN ('todo', 'in_progress', 'done')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workflows (
  id serial PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id)
);

CREATE TABLE workflow_statuses (
  workflow_id int NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  status_id int NOT NULL REFERENCES statuses(id),
  position int NOT NULL DEFAULT 0,
  is_initial boolean NOT NULL DEFAULT false,
  allow_all boolean NOT NULL DEFAULT false,
  PRIMARY KEY (workflow_id, status_id)
);

CREATE TABLE workflow_transitions (
  id serial PRIMARY KEY,
  workflow_id int NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  from_status_id int NOT NULL REFERENCES statuses(id),
  to_status_id int NOT NULL REFERENCES statuses(id),
  name text NOT NULL,
  conditions jsonb NOT NULL DEFAULT '{}',
  validators jsonb NOT NULL DEFAULT '{}',
  post_functions jsonb NOT NULL DEFAULT '{}',
  UNIQUE (workflow_id, from_status_id, to_status_id)
);

CREATE TABLE spaces (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE CHECK (key ~ '^[A-Z]{2,10}$'),
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('scrum', 'kanban')),
  lead_id int REFERENCES users(id),
  category text,
  description text,
  icon text NOT NULL DEFAULT 'layers',
  default_assignee text NOT NULL DEFAULT 'unassigned' CHECK (default_assignee IN ('unassigned', 'lead')),
  next_number int NOT NULL DEFAULT 1,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id)
);

CREATE TABLE space_roles (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (space_id, name)
);

CREATE TABLE space_members (
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  role_id int NOT NULL REFERENCES space_roles(id) ON DELETE CASCADE,
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX space_members_user ON space_members(user_id);

CREATE TABLE space_permissions (
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  permission text NOT NULL,
  role_id int NOT NULL REFERENCES space_roles(id) ON DELETE CASCADE,
  PRIMARY KEY (space_id, permission, role_id)
);

CREATE TABLE priorities (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  position int NOT NULL,
  UNIQUE (space_id, name)
);

CREATE TABLE work_types (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  icon text NOT NULL DEFAULT 'task',
  level int NOT NULL CHECK (level IN (1, 0, -1)),
  workflow_id int NOT NULL REFERENCES workflows(id),
  description_template text,
  UNIQUE (space_id, name)
);

CREATE TABLE components (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  lead_id int REFERENCES users(id),
  default_assignee_id int REFERENCES users(id),
  UNIQUE (space_id, name)
);

CREATE TABLE versions (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  start_date date,
  release_date date,
  status text NOT NULL DEFAULT 'unreleased' CHECK (status IN ('unreleased', 'released', 'archived')),
  UNIQUE (space_id, name)
);

CREATE TABLE work_items (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id),
  number int NOT NULL,
  key text NOT NULL UNIQUE,
  type_id int NOT NULL REFERENCES work_types(id),
  parent_id int REFERENCES work_items(id),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 255),
  description text,
  status_id int NOT NULL REFERENCES statuses(id),
  resolution text,
  priority_id int REFERENCES priorities(id),
  assignee_id int REFERENCES users(id),
  reporter_id int REFERENCES users(id),
  due_date date,
  start_date date,
  story_points numeric,
  original_estimate_min int,
  remaining_estimate_min int,
  time_spent_min int NOT NULL DEFAULT 0,
  rank text COLLATE "C" NOT NULL,
  labels text[] NOT NULL DEFAULT '{}',
  flagged boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
  search tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(summary, '')), 'A') ||
    setweight(to_tsvector('english', regexp_replace(coalesce(description, ''), '<[^>]+>', ' ', 'g')), 'B')
  ) STORED
);
CREATE INDEX work_items_space ON work_items(space_id) WHERE deleted_at IS NULL;
CREATE INDEX work_items_parent ON work_items(parent_id);
CREATE INDEX work_items_assignee ON work_items(assignee_id);
CREATE INDEX work_items_status ON work_items(status_id);
CREATE INDEX work_items_rank ON work_items(rank);
CREATE INDEX work_items_search ON work_items USING gin(search);
CREATE INDEX work_items_labels ON work_items USING gin(labels);

-- Keys never get reused; a moved item's old key redirects here (WI-02).
CREATE TABLE old_keys (
  key text PRIMARY KEY,
  work_item_id int NOT NULL REFERENCES work_items(id)
);

CREATE TABLE item_components (
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  component_id int NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  PRIMARY KEY (work_item_id, component_id)
);

CREATE TABLE item_versions (
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  version_id int NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('fix', 'affects')),
  PRIMARY KEY (work_item_id, version_id, kind)
);

CREATE TABLE custom_fields (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('text', 'paragraph', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'labels')),
  options jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id)
);

-- Enabled per space and work type; a null work_type_id applies to every type in the space.
CREATE TABLE custom_field_contexts (
  id serial PRIMARY KEY,
  field_id int NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  work_type_id int REFERENCES work_types(id) ON DELETE CASCADE,
  required boolean NOT NULL DEFAULT false,
  default_value jsonb,
  position int NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX custom_field_contexts_uniq ON custom_field_contexts(field_id, space_id, coalesce(work_type_id, 0));

CREATE TABLE custom_field_values (
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  field_id int NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
  value jsonb,
  PRIMARY KEY (work_item_id, field_id)
);

CREATE TABLE boards (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('scrum', 'kanban')),
  filter_query text NOT NULL,
  column_mode text NOT NULL DEFAULT 'simplified' CHECK (column_mode IN ('simplified', 'advanced')),
  estimation_statistic text NOT NULL DEFAULT 'original_estimate' CHECK (estimation_statistic IN ('story_points', 'original_estimate', 'issue_count')),
  time_tracking boolean NOT NULL DEFAULT true,
  sprint_pattern text NOT NULL DEFAULT '{space} Sprint {n}',
  next_sprint_number int NOT NULL DEFAULT 1,
  done_hide_days int NOT NULL DEFAULT 14,
  quick_filters jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id)
);

CREATE TABLE board_columns (
  id serial PRIMARY KEY,
  board_id int NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name text NOT NULL,
  position int NOT NULL,
  status_ids int[] NOT NULL DEFAULT '{}',
  min_items int,
  max_items int
);

CREATE TABLE sprints (
  id serial PRIMARY KEY,
  board_id int NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name text NOT NULL,
  goal text,
  start_date date,
  end_date date,
  state text NOT NULL DEFAULT 'future' CHECK (state IN ('future', 'active', 'closed')),
  completed_at timestamptz,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id)
);

-- removed_at IS NULL marks current membership; earlier rows are the item's sprint history.
CREATE TABLE sprint_items (
  id serial PRIMARY KEY,
  sprint_id int NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);
CREATE INDEX sprint_items_item ON sprint_items(work_item_id) WHERE removed_at IS NULL;
CREATE INDEX sprint_items_sprint ON sprint_items(sprint_id) WHERE removed_at IS NULL;

CREATE TABLE worklogs (
  id serial PRIMARY KEY,
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  started_at timestamptz NOT NULL,
  minutes int NOT NULL CHECK (minutes > 0),
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX worklogs_item ON worklogs(work_item_id);
CREATE INDEX worklogs_user_started ON worklogs(user_id, started_at);

CREATE TABLE comments (
  id serial PRIMARY KEY,
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  body text NOT NULL,
  edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX comments_item ON comments(work_item_id);

CREATE TABLE attachments (
  id serial PRIMARY KEY,
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  filename text NOT NULL,
  stored_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE item_links (
  id serial PRIMARY KEY,
  source_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  target_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('blocks', 'relates', 'duplicates', 'clones')),
  created_by int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, target_id, type)
);

CREATE TABLE watchers (
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  PRIMARY KEY (work_item_id, user_id)
);

CREATE TABLE history (
  id serial PRIMARY KEY,
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int REFERENCES users(id),
  field text NOT NULL,
  old_value text,
  new_value text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX history_item ON history(work_item_id, changed_at);
CREATE INDEX history_field ON history(field, new_value);

CREATE TABLE saved_filters (
  id serial PRIMARY KEY,
  name text NOT NULL,
  query text NOT NULL,
  owner_id int NOT NULL REFERENCES users(id),
  sharing text NOT NULL DEFAULT 'private' CHECK (sharing IN ('private', 'space', 'everyone')),
  share_space_id int REFERENCES spaces(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE stars (
  user_id int NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('space', 'board', 'filter')),
  target_id int NOT NULL,
  PRIMARY KEY (user_id, kind, target_id)
);

CREATE TABLE recent_items (
  user_id int NOT NULL REFERENCES users(id),
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, work_item_id)
);

CREATE TABLE recent_spaces (
  user_id int NOT NULL REFERENCES users(id),
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, space_id)
);
