-- BE-14, WI-11, P-56. A bulk change of up to 1,000 work items runs in the background and can be followed from any request.
CREATE TABLE bulk_jobs (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  operation text NOT NULL CHECK (operation IN ('status', 'assignee', 'sprint', 'labels', 'priority', 'delete')),
  params jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  total int NOT NULL,
  done int NOT NULL DEFAULT 0,
  changed int NOT NULL DEFAULT 0,
  skipped int NOT NULL DEFAULT 0,
  failed int NOT NULL DEFAULT 0,
  results jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX bulk_jobs_user ON bulk_jobs(user_id, created_at DESC);
