-- Feed search support: trigram indexes for case-insensitive title/description
-- substring search, plus a lower(category) index for the category filter.
-- Indexes only: no schema or data changes. Managed Postgres offerings that
-- restrict CREATE EXTENSION may need the extension pre-installed by the
-- operator; the indexes can be dropped independently to roll back.
-- Rollback: DROP INDEX idx_polls_title_trgm, idx_polls_description_trgm,
-- idx_polls_category_lower (extension may be left installed harmlessly).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_polls_title_trgm
  ON polls USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_polls_description_trgm
  ON polls USING gin (description gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_polls_category_lower
  ON polls (lower(category));
