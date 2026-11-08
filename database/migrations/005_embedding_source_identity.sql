-- A withdrawal can race with an INSERT whose statement snapshot still sees the
-- old grant. RLS hides that stale row, but it must not block a new approved grant
-- through a conflicting key. Bind cache identity to the exact source publication.
ALTER TABLE app.memory_embeddings ADD COLUMN source_id uuid
  GENERATED ALWAYS AS (coalesce(grant_id,memory_id)) STORED NOT NULL;
ALTER TABLE app.memory_embeddings DROP CONSTRAINT memory_embeddings_pkey;
ALTER TABLE app.memory_embeddings ADD PRIMARY KEY(viewer_id,memory_id,version,model,revision,source_id);
