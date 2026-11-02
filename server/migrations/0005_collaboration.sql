-- BE-5. Mentions (P-05, WI-07), uploaded avatars (P-32), notification de-duplication.

-- Who a comment mentions. Kept so that editing a comment notifies only people newly mentioned.
CREATE TABLE comment_mentions (
  comment_id int NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  PRIMARY KEY (comment_id, user_id)
);

-- The stored file behind an uploaded avatar; users.avatar then holds the URL that serves it.
ALTER TABLE users ADD COLUMN avatar_file text;

-- Notifications of a watcher or mentioned person: never two for one event, and reads by user and tab stay cheap.
CREATE INDEX notifications_item ON notifications(work_item_id);
