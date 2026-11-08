CREATE TABLE app.conversations (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New conversation' CHECK(char_length(btrim(title)) BETWEEN 1 AND 120),
  next_sequence integer NOT NULL DEFAULT 1 CHECK(next_sequence BETWEEN 1 AND 501),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,owner_id)
);
CREATE INDEX conversations_owner_recent ON app.conversations(owner_id,updated_at DESC,id DESC);
-- One row is an atomic user/assistant turn. A failed reply keeps its user message
-- and stable identities; retrying does not append another user message.
CREATE TABLE app.conversation_turns (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL,
  owner_id text NOT NULL,
  assistant_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND 500),
  question text NOT NULL CHECK(char_length(btrim(question)) BETWEEN 1 AND 2000),
  scope text NOT NULL CHECK(scope='all' OR scope ~ '^[a-f0-9-]{36}$'),
  state text NOT NULL DEFAULT 'processing' CHECK(state IN('processing','completed','failed')),
  current_attempt_id uuid NOT NULL,
  answer_text text CHECK(char_length(answer_text) BETWEEN 1 AND 6000),
  reply_facts jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(reply_facts)='array' AND jsonb_array_length(reply_facts)<=30),
  source_ids jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(source_ids)='array' AND jsonb_array_length(source_ids)<=30),
  dependencies jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(dependencies)='array' AND jsonb_array_length(dependencies)<=1024),
  mode text CHECK(mode IN('ai','context-only')),
  model text CHECK(char_length(model) BETWEEN 2 AND 160),
  retrieval jsonb CHECK(jsonb_typeof(retrieval)='object'),
  history_info jsonb CHECK(jsonb_typeof(history_info)='object'),
  error_status integer CHECK(error_status BETWEEN 400 AND 599),
  error_message text CHECK(char_length(error_message)<=300),
  extraction_state text NOT NULL DEFAULT 'idle' CHECK(extraction_state IN('idle','processing','completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  processing_started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE(id,conversation_id,owner_id),
  UNIQUE(conversation_id,sequence),
  FOREIGN KEY(conversation_id,owner_id) REFERENCES app.conversations(id,owner_id) ON DELETE CASCADE,
  CHECK((state='completed' AND answer_text IS NOT NULL AND mode IS NOT NULL AND finished_at IS NOT NULL)
     OR (state='processing' AND answer_text IS NULL AND finished_at IS NULL)
     OR (state='failed' AND answer_text IS NULL AND error_status IS NOT NULL AND finished_at IS NOT NULL))
);
CREATE UNIQUE INDEX conversation_one_processing ON app.conversation_turns(conversation_id) WHERE state='processing';
CREATE INDEX conversation_turns_owner ON app.conversation_turns(owner_id,conversation_id,sequence DESC);
CREATE TABLE app.conversation_attempts (
  id uuid PRIMARY KEY,
  turn_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  owner_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,turn_id,conversation_id,owner_id),
  FOREIGN KEY(turn_id,conversation_id,owner_id) REFERENCES app.conversation_turns(id,conversation_id,owner_id) ON DELETE CASCADE
);
ALTER TABLE app.conversation_turns ADD CONSTRAINT conversation_current_attempt_fk
  FOREIGN KEY(current_attempt_id,id,conversation_id,owner_id) REFERENCES app.conversation_attempts(id,turn_id,conversation_id,owner_id)
  DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE app.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.conversation_turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.conversation_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY conversations_private ON app.conversations TO connectedmind_app USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id());
CREATE POLICY turns_private ON app.conversation_turns TO connectedmind_app USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id());
CREATE POLICY attempts_private ON app.conversation_attempts FOR SELECT TO connectedmind_app USING(owner_id=app.actor_id());
CREATE POLICY attempts_create ON app.conversation_attempts FOR INSERT TO connectedmind_app WITH CHECK(owner_id=app.actor_id());
GRANT SELECT,INSERT,DELETE ON app.conversations TO connectedmind_app;
GRANT UPDATE(title,next_sequence,updated_at) ON app.conversations TO connectedmind_app;
GRANT SELECT,INSERT ON app.conversation_turns,app.conversation_attempts TO connectedmind_app;
GRANT UPDATE(state,current_attempt_id,answer_text,reply_facts,source_ids,dependencies,mode,model,retrieval,history_info,error_status,error_message,extraction_state,processing_started_at,finished_at) ON app.conversation_turns TO connectedmind_app;

ALTER TABLE app.memories ADD COLUMN source_turn_id uuid REFERENCES app.conversation_turns(id) ON DELETE SET NULL;
CREATE FUNCTION app.validate_memory_message_source() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.source_turn_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app.conversation_turns t WHERE t.id=NEW.source_turn_id AND t.owner_id=NEW.owner_id) THEN
    RAISE EXCEPTION 'Memory source must belong to its owner' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.validate_memory_message_source() FROM PUBLIC;
CREATE TRIGGER memory_message_source BEFORE INSERT OR UPDATE OF source_turn_id ON app.memories
  FOR EACH ROW EXECUTE FUNCTION app.validate_memory_message_source();
