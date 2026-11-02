-- iJIRA baseline schema (spec section 14), reviewed against PLAN.md section 5.3 in BE-0.
--
-- Column rule: spec section 14 says all tables carry id, created_at, updated_at, created_by, and that
-- deletes are soft. Entity tables follow it. Join tables, append-only logs (history, audit_log) and
-- per-user rows (stars, recents, preferences, notifications) do not: they have no independent lifecycle.
-- ON DELETE CASCADE exists only for the hard purge of soft-deleted rows (for example SP-03, 60 days).
--
-- Section 5.3 outcome:
--   spaces.type                   Removed. Board type lives on boards (P-03).
--   final-status concept          statuses.is_final added, unconnected to anything: P-21 is open. See below.
--   groups, filter sharing        user_groups, user_group_members; saved_filters 'group' sharing (P-13, SE-04).
--   notifications                 notifications (P-05, NT-01).
--   linked pages                  item_page_links (IN-03).
--   product name                  site_settings row, migration 0002 (P-16).
--   user tabs, sidebar            user_preferences (SP-05, NV-02).
--   board admins                  board_admins (SC-18).
--   swimlanes, colours, layout    boards.swimlane_config, card_colors, card_layout (SC-14, SC-19).
--   working days                  boards.working_days, non_working_dates (SC-21).
--   linked sprints                sprint_boards (SC-07).
--   numeric custom estimation     'custom_field' statistic, boards.estimation_field_id (SC-20).
--   archive marker                work_items.archived_at, archived_by (item menu).
--   fields per work type          work_type_fields: order and required, standard and custom (U-SET).
--   priority icons                priorities.icon (U-SET).
--   resolution list               resolutions; work_items.resolution_id. Values arrive with BE-3 (A-09, P-21).
--   labels                        Kept as text[] with a GIN index: free text, no attributes of its own, and
--                                 containment and autocomplete both work on it. BE's call per section 5.3.
--   named permission schemes      Kept per-space space_permissions (A-05).
-- Left out on purpose: security_level_id (US-08 is backlog), dashboards, gadgets and automation (Phases 3, 4).

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE users (
  id serial PRIMARY KEY,
  username text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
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
-- Sign-in accepts either identifier (US-01), so neither may differ from another by case alone.
CREATE UNIQUE INDEX users_username_uniq ON users (lower(username));
CREATE UNIQUE INDEX users_email_uniq ON users (lower(email));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE site_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by int REFERENCES users(id)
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
CREATE INDEX audit_log_entity ON audit_log(entity, entity_id, created_at);
CREATE INDEX audit_log_actor ON audit_log(actor_id, created_at);

CREATE TABLE user_groups (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX user_groups_name_uniq ON user_groups (lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE user_group_members (
  group_id int NOT NULL REFERENCES user_groups(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX user_group_members_user ON user_group_members(user_id);

-- Keys are chosen by the client: for example 'sidebar' or 'tabs'.
CREATE TABLE user_preferences (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE statuses (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  category text NOT NULL CHECK (category IN ('todo', 'in_progress', 'done')),
  -- P-07 needs this mark. P-21 is open and decides how it behaves, so: no default (P-21 question 2), no trigger
  -- or constraint tying it to resolution, and it may move to per-workflow in a later migration (question 1).
  is_final boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);

CREATE TABLE resolutions (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  position int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);

CREATE TABLE workflows (
  id serial PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  UNIQUE (workflow_id, from_status_id, to_status_id)
);

CREATE TABLE spaces (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE CHECK (key ~ '^[A-Z]{2,10}$'),
  name text NOT NULL,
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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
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
  icon text NOT NULL,
  position int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
  UNIQUE (space_id, name)
);

CREATE TABLE components (
  id serial PRIMARY KEY,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  lead_id int REFERENCES users(id),
  default_assignee_id int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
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
  resolution_id int REFERENCES resolutions(id),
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
  archived_at timestamptz,
  archived_by int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
  search tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(summary, '')), 'A') ||
    setweight(to_tsvector('english', regexp_replace(coalesce(description, ''), '<[^>]+>', ' ', 'g')), 'B')
  ) STORED,
  UNIQUE (space_id, number)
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
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);

-- Where a custom field is available. A null work_type_id applies to every type in the space.
CREATE TABLE custom_field_contexts (
  id serial PRIMARY KEY,
  field_id int NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
  space_id int NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  work_type_id int REFERENCES work_types(id) ON DELETE CASCADE,
  default_value jsonb
);
CREATE UNIQUE INDEX custom_field_contexts_uniq ON custom_field_contexts(field_id, space_id, coalesce(work_type_id, 0));

-- A work type's screen: which fields it shows, their order, whether required (U-SET).
CREATE TABLE work_type_fields (
  id serial PRIMARY KEY,
  work_type_id int NOT NULL REFERENCES work_types(id) ON DELETE CASCADE,
  standard_field text,
  custom_field_id int REFERENCES custom_fields(id) ON DELETE CASCADE,
  position int NOT NULL,
  required boolean NOT NULL DEFAULT false,
  CHECK ((standard_field IS NULL) <> (custom_field_id IS NULL))
);
CREATE UNIQUE INDEX work_type_fields_standard_uniq ON work_type_fields(work_type_id, standard_field) WHERE standard_field IS NOT NULL;
CREATE UNIQUE INDEX work_type_fields_custom_uniq ON work_type_fields(work_type_id, custom_field_id) WHERE custom_field_id IS NOT NULL;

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
  estimation_statistic text NOT NULL DEFAULT 'original_estimate'
    CHECK (estimation_statistic IN ('story_points', 'original_estimate', 'issue_count', 'custom_field')),
  estimation_field_id int REFERENCES custom_fields(id),
  time_tracking boolean NOT NULL DEFAULT true,
  sprint_pattern text NOT NULL DEFAULT '{space} Sprint {n}',
  next_sprint_number int NOT NULL DEFAULT 1,
  kanban_backlog boolean NOT NULL DEFAULT false,
  done_hide_days int NOT NULL DEFAULT 14,
  quick_filters jsonb NOT NULL DEFAULT '[]',
  swimlane_config jsonb NOT NULL DEFAULT '{}',
  card_colors jsonb NOT NULL DEFAULT '{}',
  card_layout jsonb NOT NULL DEFAULT '[]',
  -- ISO weekday numbers, 1 is Monday.
  working_days int[] NOT NULL DEFAULT '{1,2,3,4,5}',
  non_working_dates date[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz,
  CHECK ((estimation_statistic = 'custom_field') = (estimation_field_id IS NOT NULL))
);
CREATE INDEX boards_space ON boards(space_id);

CREATE TABLE board_admins (
  board_id int NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  PRIMARY KEY (board_id, user_id)
);

CREATE TABLE board_columns (
  id serial PRIMARY KEY,
  board_id int NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name text NOT NULL,
  position int NOT NULL,
  status_ids int[] NOT NULL DEFAULT '{}',
  min_items int,
  max_items int,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id)
);
CREATE INDEX board_columns_board ON board_columns(board_id, position);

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
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);
CREATE INDEX sprints_board ON sprints(board_id, state);

-- Other boards a sprint is shared with (SC-07). sprints.board_id stays the owning board.
CREATE TABLE sprint_boards (
  sprint_id int NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  board_id int NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  PRIMARY KEY (sprint_id, board_id)
);
CREATE INDEX sprint_boards_board ON sprint_boards(board_id);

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
  created_by int REFERENCES users(id),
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
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX attachments_item ON attachments(work_item_id);

CREATE TABLE item_links (
  id serial PRIMARY KEY,
  source_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  target_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('blocks', 'relates', 'duplicates', 'clones')),
  created_by int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, target_id, type)
);
CREATE INDEX item_links_target ON item_links(target_id);

CREATE TABLE item_page_links (
  id serial PRIMARY KEY,
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  url text NOT NULL,
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);
CREATE INDEX item_page_links_item ON item_page_links(work_item_id);

CREATE TABLE watchers (
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  PRIMARY KEY (work_item_id, user_id)
);
CREATE INDEX watchers_user ON watchers(user_id);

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

CREATE TABLE notifications (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tab text NOT NULL CHECK (tab IN ('direct', 'watching')),
  event text NOT NULL,
  actor_id int REFERENCES users(id),
  work_item_id int REFERENCES work_items(id) ON DELETE CASCADE,
  detail jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id, tab, created_at DESC);
CREATE INDEX notifications_unread ON notifications(user_id) WHERE read_at IS NULL;

CREATE TABLE saved_filters (
  id serial PRIMARY KEY,
  name text NOT NULL,
  query text NOT NULL,
  owner_id int NOT NULL REFERENCES users(id),
  sharing text NOT NULL DEFAULT 'private' CHECK (sharing IN ('private', 'space', 'group', 'everyone')),
  share_space_id int REFERENCES spaces(id) ON DELETE SET NULL,
  share_group_id int REFERENCES user_groups(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by int REFERENCES users(id),
  deleted_at timestamptz
);
CREATE INDEX saved_filters_owner ON saved_filters(owner_id);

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

-- Every table with updated_at keeps it current, whichever code path wrote the row.
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'updated_at'
  LOOP
    EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END;
$$;
