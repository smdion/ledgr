-- v0.12.3: a stored $0 of Social Security becomes "not entered", so Ledgr asks. Someone who gets none
-- types 0 once, and it stays. Not a converter: those run again on every restore, which would clear
-- that typed 0. A restore does this for backups from before this tag (backup-transforms.ts).
-- SQLite stores the amount as text, "0" or "0.00".
UPDATE `retirement_profile_people` SET `social_security_pia` = NULL WHERE CAST(`social_security_pia` AS REAL) = 0;
