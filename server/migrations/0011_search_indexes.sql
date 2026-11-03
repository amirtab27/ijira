-- BE-7 follow-up, P-12: global search must answer within a second at 100,000 work items. Trigram indexes serve the
-- ILIKE matches on key, summary and the text of the description; the existing GIN index serves full-text matches.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX work_items_summary_trgm ON work_items USING gin (summary gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX work_items_key_trgm ON work_items USING gin (key gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX work_items_description_trgm ON work_items USING gin ((regexp_replace(coalesce(description, ''), '<[^>]+>', ' ', 'g')) gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX users_name_trgm ON users USING gin (name gin_trgm_ops);
