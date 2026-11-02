-- BE-1R. P-29, P-38: deleting a user anonymises the row, clearing username and email so both can be reused.
-- NULLs never clash in a unique index, so any number of "Former user" rows can coexist.
ALTER TABLE users ALTER COLUMN username DROP NOT NULL, ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_identifiers_unless_deleted CHECK (deleted_at IS NOT NULL OR (username IS NOT NULL AND email IS NOT NULL));

-- P-30: set when an admin creates the account or resets its password, saying which; cleared when the user picks their own.
-- Null means no change is due.
ALTER TABLE users ADD COLUMN password_change_reason text CHECK (password_change_reason IN ('new_account', 'reset'));
