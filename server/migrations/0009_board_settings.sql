-- BE-12. SC-21: non-working dates carry an optional name (date -> name).
ALTER TABLE boards ADD COLUMN non_working_names jsonb NOT NULL DEFAULT '{}';
