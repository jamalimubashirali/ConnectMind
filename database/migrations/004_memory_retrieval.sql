-- Derived vectors belong to the requesting viewer and one exact permitted source.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE app.memory_embeddings (
  viewer_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  memory_id uuid NOT NULL,
  owner_id text NOT NULL,
  version integer NOT NULL,
  grant_id uuid REFERENCES app.grants(id) ON DELETE CASCADE,
  model text NOT NULL CHECK (char_length(model) BETWEEN 2 AND 160),
  revision text NOT NULL CHECK (revision ~ '^[a-zA-Z0-9_.-]{1,32}$'),
  dimensions integer NOT NULL CHECK (dimensions=2048),
  content_hash text NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
  embedding public.vector(2048) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(viewer_id,memory_id,model,revision),
  FOREIGN KEY(memory_id,version,owner_id) REFERENCES app.memory_versions(memory_id,version,owner_id) ON DELETE CASCADE,
  CHECK ((viewer_id=owner_id AND grant_id IS NULL) OR (viewer_id<>owner_id AND grant_id IS NOT NULL))
);
CREATE INDEX memory_embeddings_grant ON app.memory_embeddings(grant_id) WHERE grant_id IS NOT NULL;
-- Exact cosine search initially. A vector HNSW index cannot index 2048 dimensions;
-- evaluate halfvec indexing when the per-viewer collection warrants ANN search.
ALTER TABLE app.memory_embeddings ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION app.embedding_source_current(p_memory uuid,p_owner text,p_version integer,p_grant uuid,p_hash text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT (
    p_owner=app.actor_id() AND p_grant IS NULL AND EXISTS (
      SELECT 1 FROM app.memories m JOIN app.memory_versions v ON v.memory_id=m.id AND v.version=m.current_version
      WHERE m.id=p_memory AND m.owner_id=p_owner AND m.status='confirmed' AND m.current_version=p_version
      AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v.body,'UTF8')),'hex')=p_hash
    )
  ) OR (
    p_grant IS NOT NULL AND EXISTS (
      SELECT 1 FROM app.grants g WHERE g.id=p_grant AND g.memory_id=p_memory AND g.owner_id=p_owner
      AND g.recipient_id=app.actor_id() AND g.version=p_version AND g.active AND g.revoked_at IS NULL AND g.expires_at>now()
      AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(g.shared_text,'UTF8')),'hex')=p_hash
      AND EXISTS (SELECT 1 FROM app.connections c WHERE c.id=g.connection_id AND c.status='accepted' AND app.actor_id() IN(c.user_a,c.user_b))
    )
  );
$$;
REVOKE ALL ON FUNCTION app.embedding_source_current(uuid,text,integer,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.embedding_source_current(uuid,text,integer,uuid,text) TO connectedmind_app;
CREATE POLICY embedding_read ON app.memory_embeddings FOR SELECT TO connectedmind_app
  USING(viewer_id=app.actor_id() AND app.embedding_source_current(memory_id,owner_id,version,grant_id,content_hash));
CREATE POLICY embedding_insert ON app.memory_embeddings FOR INSERT TO connectedmind_app
  WITH CHECK(viewer_id=app.actor_id() AND app.embedding_source_current(memory_id,owner_id,version,grant_id,content_hash));
CREATE POLICY embedding_update ON app.memory_embeddings FOR UPDATE TO connectedmind_app
  USING(viewer_id=app.actor_id())
  WITH CHECK(viewer_id=app.actor_id() AND app.embedding_source_current(memory_id,owner_id,version,grant_id,content_hash));
GRANT SELECT,INSERT ON app.memory_embeddings TO connectedmind_app;
GRANT UPDATE(owner_id,version,grant_id,content_hash,embedding,dimensions,created_at) ON app.memory_embeddings TO connectedmind_app;

CREATE FUNCTION app.invalidate_memory_embeddings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.status='archived' THEN DELETE FROM app.memory_embeddings WHERE memory_id=NEW.id;
  ELSIF NEW.current_version<>OLD.current_version OR NEW.status<>'confirmed' THEN
    -- A private edit never changes the recipient's still-approved snapshot.
    DELETE FROM app.memory_embeddings WHERE memory_id=NEW.id AND viewer_id=NEW.owner_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.invalidate_memory_embeddings() FROM PUBLIC;
CREATE TRIGGER invalidate_memory_embeddings AFTER UPDATE OF status,current_version ON app.memories
  FOR EACH ROW EXECUTE FUNCTION app.invalidate_memory_embeddings();
CREATE FUNCTION app.invalidate_grant_embeddings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT NEW.active OR NEW.expires_at<=now() THEN DELETE FROM app.memory_embeddings WHERE grant_id=NEW.id; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.invalidate_grant_embeddings() FROM PUBLIC;
CREATE TRIGGER invalidate_grant_embeddings AFTER UPDATE ON app.grants
  FOR EACH ROW EXECUTE FUNCTION app.invalidate_grant_embeddings();

-- claim_ai_request already reserves the first call. Charge each additional
-- dispatch, including retrieval calls, against that same shared daily budget.
ALTER TABLE app.ai_requests ADD COLUMN provider_calls integer NOT NULL DEFAULT 0 CHECK(provider_calls BETWEEN 0 AND 4);
CREATE FUNCTION app.take_ai_provider_call(p_id uuid,p_limit integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request app.ai_requests; used integer; today date;
BEGIN
  IF p_limit NOT BETWEEN 1 AND 1000 THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(726431002);
  SELECT * INTO request FROM app.ai_requests WHERE id=p_id AND owner_id=app.actor_id() AND state='processing' FOR UPDATE;
  IF NOT FOUND OR request.provider_calls>=(CASE WHEN request.kind='extract' THEN 1 ELSE 4 END) THEN RETURN false; END IF;
  today:=(now() AT TIME ZONE 'UTC')::date;
  IF request.provider_calls>0 OR (request.created_at AT TIME ZONE 'UTC')::date<>today THEN
    SELECT count INTO used FROM app.ai_daily_budget WHERE day=today;
    IF coalesce(used,0)>=p_limit THEN RETURN false; END IF;
    INSERT INTO app.ai_daily_budget(day,count) VALUES(today,1) ON CONFLICT(day) DO UPDATE SET count=app.ai_daily_budget.count+1;
  END IF;
  UPDATE app.ai_requests SET provider_calls=provider_calls+1 WHERE id=p_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app.take_ai_provider_call(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.take_ai_provider_call(uuid,integer) TO connectedmind_app;
