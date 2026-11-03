-- BE-7. Global search shows recent boards on focus (global-search.md section 2).
CREATE TABLE recent_boards (
  user_id int NOT NULL REFERENCES users(id),
  board_id int NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, board_id)
);
CREATE INDEX recent_boards_user ON recent_boards(user_id, viewed_at DESC);
