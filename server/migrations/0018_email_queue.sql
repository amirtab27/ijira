-- BE-18. Email notifications: events wait a short while so a burst becomes one message, then a persistent outbox sends them
-- with retries. Both live in the database, so nothing is lost when the server restarts or the SMTP server is down.
CREATE TABLE email_events (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  event text NOT NULL,
  work_item_id int REFERENCES work_items(id) ON DELETE CASCADE,
  actor_id int REFERENCES users(id),
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Not before this moment: created_at plus the batch delay.
  send_after timestamptz NOT NULL,
  done_at timestamptz,
  outbox_id int
);
CREATE INDEX email_events_pending ON email_events (user_id, event) WHERE done_at IS NULL;

CREATE TABLE email_outbox (
  id serial PRIMARY KEY,
  event text NOT NULL,
  user_id int REFERENCES users(id),
  to_address text NOT NULL,
  subject text NOT NULL,
  body_text text NOT NULL,
  body_html text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX email_outbox_due ON email_outbox (next_attempt_at) WHERE status = 'pending';
