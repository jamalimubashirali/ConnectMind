CREATE TABLE app.user_preferences (
  owner_id text PRIMARY KEY REFERENCES app.profiles(id) ON DELETE CASCADE,
  use_memory boolean NOT NULL DEFAULT true,
  use_summaries boolean NOT NULL DEFAULT true,
  onboarding_dismissed boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  context_revision integer NOT NULL DEFAULT 0 CHECK(context_revision>=0),
  first_chat_at timestamptz,
  memory_reviewed_at timestamptz,
  recall_at timestamptz,
  onboarding_memory_id uuid REFERENCES app.memories(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.user_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY preferences_private ON app.user_preferences TO connectedmind_app USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id());
GRANT SELECT ON app.user_preferences TO connectedmind_app;
GRANT UPDATE(use_memory,use_summaries,onboarding_dismissed,revision,context_revision,first_chat_at,memory_reviewed_at,recall_at,onboarding_memory_id,updated_at) ON app.user_preferences TO connectedmind_app;
INSERT INTO app.user_preferences(owner_id,first_chat_at,memory_reviewed_at)
  SELECT p.id,(SELECT min(finished_at) FROM app.conversation_turns t WHERE t.owner_id=p.id AND t.state='completed'),
    (SELECT min(m.updated_at) FROM app.memories m WHERE m.owner_id=p.id AND m.status='confirmed' AND m.source_turn_id IS NOT NULL)
  FROM app.profiles p;
CREATE FUNCTION app.create_preferences() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN INSERT INTO app.user_preferences(owner_id) VALUES(NEW.id); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION app.create_preferences() FROM PUBLIC;
CREATE TRIGGER profile_preferences AFTER INSERT ON app.profiles FOR EACH ROW EXECUTE FUNCTION app.create_preferences();
CREATE FUNCTION app.validate_onboarding_memory() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.onboarding_memory_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app.memories WHERE id=NEW.onboarding_memory_id AND owner_id=NEW.owner_id) THEN
    RAISE EXCEPTION 'Onboarding memory must belong to its owner' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.validate_onboarding_memory() FROM PUBLIC;
CREATE TRIGGER onboarding_memory_owner BEFORE UPDATE OF onboarding_memory_id ON app.user_preferences FOR EACH ROW EXECUTE FUNCTION app.validate_onboarding_memory();

ALTER TABLE app.conversation_turns ADD COLUMN memory_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE app.conversation_turns ADD COLUMN preferences_revision integer NOT NULL DEFAULT 0 CHECK(preferences_revision>=0);
GRANT UPDATE(preferences_revision,memory_enabled) ON app.conversation_turns TO connectedmind_app;

CREATE TABLE app.conversation_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  owner_id text NOT NULL,
  scope text NOT NULL CHECK(scope='all' OR scope ~ '^[a-f0-9-]{36}$'),
  from_sequence integer NOT NULL CHECK(from_sequence BETWEEN 1 AND 500),
  through_sequence integer NOT NULL CHECK(through_sequence BETWEEN from_sequence AND 500),
  summary_text text NOT NULL CHECK(char_length(btrim(summary_text)) BETWEEN 1 AND 4000),
  dependencies jsonb NOT NULL CHECK(jsonb_typeof(dependencies)='array' AND jsonb_array_length(dependencies)<=512),
  source_hash text NOT NULL CHECK(source_hash ~ '^[a-f0-9]{64}$'),
  model text NOT NULL CHECK(char_length(model) BETWEEN 2 AND 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(conversation_id,owner_id) REFERENCES app.conversations(id,owner_id) ON DELETE CASCADE,
  UNIQUE(conversation_id,scope,from_sequence,through_sequence,source_hash)
);
CREATE INDEX summaries_recent ON app.conversation_summaries(owner_id,conversation_id,through_sequence DESC);
CREATE INDEX summaries_dependencies ON app.conversation_summaries USING gin(dependencies jsonb_path_ops);
ALTER TABLE app.conversation_summaries ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.summary_sources_current(p_sources jsonb) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_sources) item WHERE NOT coalesce(
    app.embedding_source_current((item->>'memoryId')::uuid,item->>'ownerId',(item->>'version')::integer,(item->>'grantId')::uuid,item->>'contentHash')
    AND ((item->>'grantId') IS NULL OR EXISTS(SELECT 1 FROM app.grants g WHERE g.id=(item->>'grantId')::uuid
      AND date_trunc('milliseconds',g.expires_at)=(item->>'expiresAt')::timestamptz)),false));
$$;
REVOKE ALL ON FUNCTION app.summary_sources_current(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.summary_sources_current(jsonb) TO connectedmind_app;
CREATE POLICY summaries_read ON app.conversation_summaries FOR SELECT TO connectedmind_app
  USING(owner_id=app.actor_id() AND app.summary_sources_current(dependencies)
    AND EXISTS(SELECT 1 FROM app.user_preferences p WHERE p.owner_id=app.actor_id() AND p.use_summaries AND (p.use_memory OR dependencies='[]'::jsonb)));
CREATE POLICY summaries_insert ON app.conversation_summaries FOR INSERT TO connectedmind_app
  WITH CHECK(owner_id=app.actor_id() AND app.summary_sources_current(dependencies)
    AND EXISTS(SELECT 1 FROM app.user_preferences p WHERE p.owner_id=app.actor_id() AND p.use_summaries AND (p.use_memory OR dependencies='[]'::jsonb)));
CREATE POLICY summaries_delete ON app.conversation_summaries FOR DELETE TO connectedmind_app USING(owner_id=app.actor_id());
GRANT SELECT,INSERT,DELETE ON app.conversation_summaries TO connectedmind_app;
CREATE INDEX conversations_export ON app.conversations(owner_id,id);
CREATE INDEX turns_export ON app.conversation_turns(owner_id,id);
CREATE INDEX memories_export ON app.memories(owner_id,id);
CREATE INDEX turns_dependencies ON app.conversation_turns USING gin(dependencies jsonb_path_ops);

CREATE FUNCTION app.take_account_budget(p_kind text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text; used integer; bucket_id bigint;
BEGIN
  actor:=app.actor_id();
  IF actor IS NULL OR p_kind NOT IN('account-delete','account-export') THEN RETURN false; END IF;
  bucket_id:=floor(extract(epoch FROM clock_timestamp())/3600);
  INSERT INTO app.request_budgets(actor_id,kind,bucket,count) VALUES(actor,p_kind,bucket_id,1)
    ON CONFLICT(actor_id,kind,bucket) DO UPDATE SET count=app.request_budgets.count+1 RETURNING count INTO used;
  RETURN used<=(CASE WHEN p_kind='account-delete' THEN 5 ELSE 3 END);
END $$;
REVOKE ALL ON FUNCTION app.take_account_budget(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.take_account_budget(text) TO connectedmind_app;

-- Account erasure runs atomically inside the identity DELETE. The authentication
-- role cannot query app tables; this narrowly scoped trigger performs cleanup.
CREATE FUNCTION app.erase_account_derived_data() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(726431002);
  IF EXISTS(SELECT 1 FROM app.ai_requests WHERE owner_id=OLD.id AND state='processing' AND created_at>now()-interval '2 minutes') THEN
    RAISE EXCEPTION 'Wait for active AI work before deletion' USING ERRCODE='P0001';
  END IF;
  DELETE FROM app.conversation_summaries WHERE dependencies @> jsonb_build_array(jsonb_build_object('ownerId',OLD.id));
  UPDATE app.conversation_turns SET state='failed',answer_text=NULL,reply_facts='[]',source_ids='[]',dependencies='[]',
    mode=NULL,model=NULL,retrieval=NULL,history_info=NULL,timings=NULL,error_status=410,
    error_message='A source account was deleted. This derived reply was removed.',finished_at=now()
    WHERE owner_id<>OLD.id AND dependencies @> jsonb_build_array(jsonb_build_object('ownerId',OLD.id));
  DELETE FROM app.invitations WHERE recipient_email=lower(OLD.email);
  DELETE FROM identity.verification WHERE identifier=OLD.email OR value=OLD.id;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION app.erase_account_derived_data() FROM PUBLIC;
CREATE TRIGGER erase_account_data BEFORE DELETE ON identity."user" FOR EACH ROW EXECUTE FUNCTION app.erase_account_derived_data();
