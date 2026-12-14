-- Final Review self-declaration (MVP high-sensitivity guardrail placeholder).
-- Records when a creator declared at publish time that the poll is not a
-- high-sensitivity category. NULL for drafts and for polls created without
-- the declaration. Rollback: ALTER TABLE polls DROP COLUMN final_review_declared_at;

ALTER TABLE polls
  ADD COLUMN IF NOT EXISTS final_review_declared_at TIMESTAMPTZ;
