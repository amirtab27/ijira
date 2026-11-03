-- Who an item's description mentions, so that editing it notifies only people newly mentioned.
CREATE TABLE description_mentions (
  work_item_id int NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  PRIMARY KEY (work_item_id, user_id)
);
