ALTER TABLE app.ai_requests DROP CONSTRAINT ai_requests_kind_check;
ALTER TABLE app.ai_requests ADD CONSTRAINT ai_requests_kind_check CHECK(kind IN('answer','extract','index'));
CREATE OR REPLACE FUNCTION app.claim_ai_request(p_id uuid,p_kind text,p_hash text,p_limit integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text; used integer;
BEGIN
  actor:=app.actor_id();
  IF actor IS NULL OR p_kind NOT IN('answer','extract','index') OR p_limit NOT BETWEEN 1 AND 1000 THEN RETURN 'invalid'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(726431002);
  UPDATE app.ai_requests SET state='failed',finished_at=now() WHERE state='processing' AND created_at<now()-interval '2 minutes';
  IF EXISTS(SELECT 1 FROM app.ai_requests WHERE id=p_id) THEN RETURN 'duplicate'; END IF;
  IF p_kind='extract' AND EXISTS(SELECT 1 FROM app.ai_requests WHERE owner_id=actor AND kind='extract' AND input_hash=p_hash AND state IN('processing','completed')) THEN RETURN 'duplicate'; END IF;
  IF EXISTS(SELECT 1 FROM app.ai_requests WHERE owner_id=actor AND state='processing') OR (SELECT count(*) FROM app.ai_requests WHERE state='processing')>=2 THEN RETURN 'busy'; END IF;
  SELECT count INTO used FROM app.ai_daily_budget WHERE day=(now() AT TIME ZONE 'UTC')::date;
  IF coalesce(used,0)>=p_limit THEN RETURN 'limit'; END IF;
  INSERT INTO app.ai_requests(id,owner_id,kind,input_hash) VALUES(p_id,actor,p_kind,p_hash);
  INSERT INTO app.ai_daily_budget(day,count) VALUES((now() AT TIME ZONE 'UTC')::date,1) ON CONFLICT(day) DO UPDATE SET count=app.ai_daily_budget.count+1;
  RETURN 'accepted';
END $$;
CREATE OR REPLACE FUNCTION app.take_ai_provider_call(p_id uuid,p_limit integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request app.ai_requests; used integer; today date;
BEGIN
  IF p_limit NOT BETWEEN 1 AND 1000 THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(726431002);
  SELECT * INTO request FROM app.ai_requests WHERE id=p_id AND owner_id=app.actor_id() AND state='processing' FOR UPDATE;
  IF NOT FOUND OR request.provider_calls>=(CASE WHEN request.kind IN('extract','index') THEN 1 ELSE 4 END) THEN RETURN false; END IF;
  today:=(now() AT TIME ZONE 'UTC')::date;
  IF request.provider_calls>0 OR (request.created_at AT TIME ZONE 'UTC')::date<>today THEN
    SELECT count INTO used FROM app.ai_daily_budget WHERE day=today;
    IF coalesce(used,0)>=p_limit THEN RETURN false; END IF;
    INSERT INTO app.ai_daily_budget(day,count) VALUES(today,1) ON CONFLICT(day) DO UPDATE SET count=app.ai_daily_budget.count+1;
  END IF;
  UPDATE app.ai_requests SET provider_calls=provider_calls+1 WHERE id=p_id; RETURN true;
END $$;

CREATE TABLE app.memory_index_backoff (
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  model text NOT NULL CHECK(char_length(model) BETWEEN 2 AND 160),
  revision text NOT NULL CHECK(revision ~ '^[a-zA-Z0-9_.-]{1,32}$'),
  failures integer NOT NULL DEFAULT 0 CHECK(failures BETWEEN 0 AND 6),
  next_attempt_at timestamptz,
  last_error integer CHECK(last_error BETWEEN 400 AND 599),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_id,model,revision)
);
ALTER TABLE app.memory_index_backoff ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_index_backoff ON app.memory_index_backoff TO connectedmind_app USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id());
GRANT SELECT,INSERT ON app.memory_index_backoff TO connectedmind_app;
GRANT UPDATE(failures,next_attempt_at,last_error,updated_at) ON app.memory_index_backoff TO connectedmind_app;

ALTER TABLE app.conversation_turns ADD COLUMN timings jsonb CHECK(jsonb_typeof(timings)='object');
ALTER TABLE app.conversation_turns ADD COLUMN progress_stage text NOT NULL DEFAULT 'preparing' CHECK(progress_stage IN('preparing','searching','ranking','answering','saving'));
ALTER TABLE app.conversation_turns ADD COLUMN rerank_enabled boolean NOT NULL DEFAULT true;
GRANT UPDATE(timings,progress_stage) ON app.conversation_turns TO connectedmind_app;

ALTER TABLE app.memory_versions ADD COLUMN source_turn_id uuid REFERENCES app.conversation_turns(id) ON DELETE SET NULL;
ALTER TABLE app.memory_versions ADD COLUMN source_evidence text CHECK(char_length(source_evidence) BETWEEN 1 AND 500);
ALTER TABLE app.memory_versions ADD COLUMN reviewed_source boolean NOT NULL DEFAULT false;
CREATE FUNCTION app.validate_version_message_source() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.source_turn_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app.conversation_turns t WHERE t.id=NEW.source_turn_id AND t.owner_id=NEW.owner_id) THEN
    RAISE EXCEPTION 'Version source must belong to its owner' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.validate_version_message_source() FROM PUBLIC;
CREATE TRIGGER version_message_source BEFORE INSERT OR UPDATE OF source_turn_id ON app.memory_versions FOR EACH ROW EXECUTE FUNCTION app.validate_version_message_source();
