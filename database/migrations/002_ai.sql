-- Store private suggestions and request metadata, never prompts or AI answers.
ALTER TABLE app.memories ADD COLUMN suggestion_evidence text CHECK (char_length(suggestion_evidence) BETWEEN 1 AND 500);
ALTER TABLE app.memories ADD COLUMN suggestion_fingerprint text CHECK (suggestion_fingerprint ~ '^[a-f0-9]{64}$');
CREATE UNIQUE INDEX unique_active_suggestion ON app.memories(owner_id,suggestion_fingerprint) WHERE status<>'archived' AND suggestion_fingerprint IS NOT NULL;

CREATE TABLE app.ai_requests (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('answer','extract')),
  input_hash text CHECK(input_hash ~ '^[a-f0-9]{64}$'),
  state text NOT NULL DEFAULT 'processing' CHECK(state IN ('processing','completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX ai_requests_owner ON app.ai_requests(owner_id,created_at);
CREATE TABLE app.ai_daily_budget(day date PRIMARY KEY, count integer NOT NULL);
ALTER TABLE app.ai_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_daily_budget ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_ai_request ON app.ai_requests FOR SELECT TO connectedmind_app USING(owner_id=app.actor_id());
GRANT SELECT ON app.ai_requests TO connectedmind_app;

CREATE FUNCTION app.claim_ai_request(p_id uuid,p_kind text,p_hash text,p_limit integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text; used integer;
BEGIN
  actor:=app.actor_id();
  IF actor IS NULL OR p_kind NOT IN ('answer','extract') OR p_limit NOT BETWEEN 1 AND 1000 THEN RETURN 'invalid'; END IF;
  -- Serialize claims only, never hold a database lock during a provider call.
  PERFORM pg_catalog.pg_advisory_xact_lock(726431002);
  UPDATE app.ai_requests SET state='failed',finished_at=now() WHERE state='processing' AND created_at<now()-interval '2 minutes';
  IF EXISTS(SELECT 1 FROM app.ai_requests WHERE id=p_id) THEN RETURN 'duplicate'; END IF;
  IF p_kind='extract' AND EXISTS(SELECT 1 FROM app.ai_requests WHERE owner_id=actor AND kind='extract' AND input_hash=p_hash AND state IN ('processing','completed')) THEN RETURN 'duplicate'; END IF;
  IF EXISTS(SELECT 1 FROM app.ai_requests WHERE owner_id=actor AND state='processing') OR (SELECT count(*) FROM app.ai_requests WHERE state='processing')>=2 THEN RETURN 'busy'; END IF;
  SELECT count INTO used FROM app.ai_daily_budget WHERE day=(now() AT TIME ZONE 'UTC')::date;
  IF coalesce(used,0)>=p_limit THEN RETURN 'limit'; END IF;
  INSERT INTO app.ai_requests(id,owner_id,kind,input_hash) VALUES(p_id,actor,p_kind,p_hash);
  INSERT INTO app.ai_daily_budget(day,count) VALUES((now() AT TIME ZONE 'UTC')::date,1) ON CONFLICT(day) DO UPDATE SET count=app.ai_daily_budget.count+1;
  RETURN 'accepted';
END $$;
REVOKE ALL ON FUNCTION app.claim_ai_request(uuid,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.claim_ai_request(uuid,text,text,integer) TO connectedmind_app;

CREATE FUNCTION app.finish_ai_request(p_id uuid,p_success boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  UPDATE app.ai_requests SET state=CASE WHEN p_success THEN 'completed' ELSE 'failed' END,finished_at=now()
  WHERE id=p_id AND owner_id=app.actor_id() AND state='processing';
$$;
REVOKE ALL ON FUNCTION app.finish_ai_request(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.finish_ai_request(uuid,boolean) TO connectedmind_app;
