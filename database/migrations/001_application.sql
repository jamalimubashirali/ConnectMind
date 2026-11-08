CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO connectedmind_app;

CREATE FUNCTION app.actor_id() RETURNS text LANGUAGE sql STABLE
SET search_path = '' AS $$ SELECT nullif(current_setting('app.actor_id', true), '') $$;
CREATE FUNCTION app.actor_email() RETURNS text LANGUAGE sql STABLE
SET search_path = '' AS $$ SELECT nullif(current_setting('app.actor_email', true), '') $$;
REVOKE ALL ON FUNCTION app.actor_id(), app.actor_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.actor_id(), app.actor_email() TO connectedmind_app;

CREATE TABLE app.profiles (
  id text PRIMARY KEY REFERENCES identity."user"(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 80),
  avatar_color text NOT NULL DEFAULT 'sage' CHECK (avatar_color IN ('sage','sand','lilac')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  user_b text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  label_a_to_b text NOT NULL,
  label_b_to_a text NOT NULL,
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted','disconnected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_a < user_b),
  UNIQUE (user_a,user_b)
);
CREATE INDEX connections_user_b_idx ON app.connections(user_b,status);
CREATE TABLE app.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  recipient_email text NOT NULL CHECK (recipient_email = lower(recipient_email) AND length(recipient_email) <= 254),
  relationship text NOT NULL CHECK (relationship IN ('Friend','Father','Mother','Son','Daughter','Child','Parent','Mentor','Mentee','Colleague','Other')),
  token_hash text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked','declined')),
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending','sent','failed')),
  accepted_by text REFERENCES app.profiles(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX invitations_pending_idx ON app.invitations(inviter_id,recipient_email) WHERE status='pending';
CREATE INDEX invitations_recipient_idx ON app.invitations(recipient_email,status);

CREATE TABLE app.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('Education','Career','Goals','Projects','Skills','Personal')),
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','suggested','archived')),
  source_label text NOT NULL DEFAULT 'A private note you added',
  current_version integer NOT NULL DEFAULT 1 CHECK (current_version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,owner_id)
);
CREATE INDEX memories_owner_idx ON app.memories(owner_id,status);
CREATE TABLE app.memory_versions (
  memory_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  owner_id text NOT NULL,
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(memory_id,version),
  UNIQUE(memory_id,version,owner_id),
  FOREIGN KEY(memory_id,owner_id) REFERENCES app.memories(id,owner_id) ON DELETE CASCADE
);
ALTER TABLE app.memories ADD CONSTRAINT memory_current_version_fk
  FOREIGN KEY(id,current_version,owner_id) REFERENCES app.memory_versions(memory_id,version,owner_id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE app.grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  recipient_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES app.connections(id) ON DELETE CASCADE,
  memory_id uuid NOT NULL,
  version integer NOT NULL,
  shared_text text NOT NULL CHECK (length(shared_text) BETWEEN 1 AND 2000),
  category text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  published_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(memory_id,version,owner_id) REFERENCES app.memory_versions(memory_id,version,owner_id) ON DELETE CASCADE,
  CHECK(owner_id <> recipient_id),
  CHECK(expires_at > published_at),
  CHECK(expires_at <= published_at + interval '90 days'),
  CHECK((active AND revoked_at IS NULL) OR NOT active)
);
CREATE UNIQUE INDEX grants_current_idx ON app.grants(owner_id,recipient_id,memory_id) WHERE active;
CREATE INDEX grants_recipient_idx ON app.grants(recipient_id,active,expires_at);
CREATE INDEX grants_connection_idx ON app.grants(connection_id);
CREATE INDEX grants_memory_idx ON app.grants(memory_id);

CREATE TABLE app.sharing_controls (
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  recipient_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0 CHECK(revision >= 0),
  PRIMARY KEY(owner_id,recipient_id),
  CHECK(owner_id <> recipient_id)
);

CREATE TABLE app.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  actor_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  recipient_id text REFERENCES app.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('memory','sharing','access')),
  title text NOT NULL CHECK (length(title) <= 180),
  detail text NOT NULL CHECK (length(detail) <= 400),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_owner_idx ON app.audit_events(owner_id,created_at DESC);
CREATE TABLE app.request_budgets (
  actor_id text NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  bucket bigint NOT NULL,
  count integer NOT NULL,
  PRIMARY KEY(actor_id,kind,bucket)
);

CREATE FUNCTION app.sync_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO app.profiles(id,display_name)
  VALUES(NEW.id, trim(NEW.name))
  ON CONFLICT(id) DO UPDATE SET display_name=excluded.display_name;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.sync_profile() FROM PUBLIC;
CREATE TRIGGER sync_app_profile AFTER INSERT OR UPDATE OF name ON identity."user"
FOR EACH ROW EXECUTE FUNCTION app.sync_profile();
INSERT INTO app.profiles(id,display_name) SELECT id,trim(name) FROM identity."user" ON CONFLICT DO NOTHING;

CREATE FUNCTION app.validate_grant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE fact app.memory_versions; memory app.memories; connection app.connections;
BEGIN
  SELECT * INTO memory FROM app.memories WHERE id=NEW.memory_id AND owner_id=NEW.owner_id;
  SELECT * INTO fact FROM app.memory_versions WHERE memory_id=NEW.memory_id AND version=NEW.version AND owner_id=NEW.owner_id;
  SELECT * INTO connection FROM app.connections WHERE id=NEW.connection_id;
  IF memory.id IS NULL OR memory.status <> 'confirmed' OR fact.body IS NULL
     OR NEW.shared_text <> fact.body OR NEW.category <> memory.category
     OR connection.status IS DISTINCT FROM 'accepted'
     OR NOT ((connection.user_a=NEW.owner_id AND connection.user_b=NEW.recipient_id)
       OR (connection.user_b=NEW.owner_id AND connection.user_a=NEW.recipient_id))
  THEN RAISE EXCEPTION 'Invalid sharing grant' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.validate_grant() FROM PUBLIC;
CREATE TRIGGER validate_published_grant BEFORE INSERT ON app.grants
FOR EACH ROW EXECUTE FUNCTION app.validate_grant();

CREATE FUNCTION app.archive_grants() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.status='archived' AND OLD.status <> 'archived' THEN
    UPDATE app.grants SET active=false,revoked_at=now() WHERE memory_id=NEW.id AND active;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.archive_grants() FROM PUBLIC;
CREATE TRIGGER archive_memory_grants AFTER UPDATE OF status ON app.memories FOR EACH ROW EXECUTE FUNCTION app.archive_grants();

CREATE FUNCTION app.disconnect_grants() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.status='disconnected' AND OLD.status <> 'disconnected' THEN
    UPDATE app.grants SET active=false,revoked_at=now() WHERE connection_id=NEW.id AND active;
    UPDATE app.sharing_controls SET revision=revision+1
      WHERE (owner_id=NEW.user_a AND recipient_id=NEW.user_b) OR (owner_id=NEW.user_b AND recipient_id=NEW.user_a);
    INSERT INTO app.audit_events(owner_id,actor_id,recipient_id,event_type,title,detail)
    VALUES (NEW.user_a,app.actor_id(),NEW.user_b,'sharing','A connection was ended','Future access has stopped in both directions. Earlier disclosures cannot be recalled.'),
           (NEW.user_b,app.actor_id(),NEW.user_a,'sharing','A connection was ended','Future access has stopped in both directions. Earlier disclosures cannot be recalled.');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.disconnect_grants() FROM PUBLIC;
CREATE TRIGGER disconnect_connection_grants AFTER UPDATE OF status ON app.connections FOR EACH ROW EXECUTE FUNCTION app.disconnect_grants();

ALTER TABLE app.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.memory_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.request_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sharing_controls ENABLE ROW LEVEL SECURITY;

CREATE POLICY connection_participant ON app.connections FOR SELECT TO connectedmind_app USING (app.actor_id() IN (user_a,user_b));
CREATE POLICY connection_disconnect ON app.connections FOR UPDATE TO connectedmind_app
USING (app.actor_id() IN (user_a,user_b) AND status='accepted')
WITH CHECK(app.actor_id() IN (user_a,user_b) AND status='disconnected');

CREATE POLICY invitation_read ON app.invitations FOR SELECT TO connectedmind_app
USING (inviter_id=app.actor_id() OR recipient_email=app.actor_email());
CREATE POLICY invitation_create ON app.invitations FOR INSERT TO connectedmind_app
WITH CHECK(inviter_id=app.actor_id() AND recipient_email<>app.actor_email() AND status='pending' AND accepted_by IS NULL);
CREATE POLICY invitation_refresh ON app.invitations FOR UPDATE TO connectedmind_app
USING(inviter_id=app.actor_id() AND status='pending') WITH CHECK(inviter_id=app.actor_id() AND status='pending');

CREATE POLICY visible_profile ON app.profiles FOR SELECT TO connectedmind_app USING (
  id=app.actor_id()
  OR EXISTS(SELECT 1 FROM app.connections c WHERE c.status='accepted'
    AND ((c.user_a=app.actor_id() AND c.user_b=profiles.id) OR (c.user_b=app.actor_id() AND c.user_a=profiles.id)))
  OR EXISTS(SELECT 1 FROM app.invitations i WHERE i.inviter_id=profiles.id AND i.recipient_email=app.actor_email() AND i.status='pending' AND i.expires_at>now())
);
CREATE POLICY private_memories_read ON app.memories FOR SELECT TO connectedmind_app USING(owner_id=app.actor_id());
CREATE POLICY private_memories_insert ON app.memories FOR INSERT TO connectedmind_app WITH CHECK(owner_id=app.actor_id() AND status IN ('confirmed','suggested'));
CREATE POLICY private_memories_update ON app.memories FOR UPDATE TO connectedmind_app USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id());
CREATE POLICY private_versions_read ON app.memory_versions FOR SELECT TO connectedmind_app USING(owner_id=app.actor_id());
CREATE POLICY private_versions_insert ON app.memory_versions FOR INSERT TO connectedmind_app WITH CHECK(owner_id=app.actor_id());

CREATE POLICY grant_read ON app.grants FOR SELECT TO connectedmind_app USING(
  owner_id=app.actor_id()
  OR (recipient_id=app.actor_id() AND active AND revoked_at IS NULL AND expires_at>now()
    AND EXISTS(SELECT 1 FROM app.connections c WHERE c.id=grants.connection_id AND c.status='accepted' AND app.actor_id() IN (c.user_a,c.user_b)))
);
CREATE POLICY grant_insert ON app.grants FOR INSERT TO connectedmind_app WITH CHECK(owner_id=app.actor_id());
CREATE POLICY grant_revoke ON app.grants FOR UPDATE TO connectedmind_app USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id() AND NOT active AND revoked_at IS NOT NULL);

CREATE POLICY controls_read ON app.sharing_controls FOR SELECT TO connectedmind_app USING(owner_id=app.actor_id());
CREATE POLICY controls_update ON app.sharing_controls FOR UPDATE TO connectedmind_app
USING(owner_id=app.actor_id()) WITH CHECK(owner_id=app.actor_id());

CREATE POLICY audit_read ON app.audit_events FOR SELECT TO connectedmind_app USING(owner_id=app.actor_id());
CREATE POLICY audit_insert ON app.audit_events FOR INSERT TO connectedmind_app WITH CHECK (
  actor_id=app.actor_id() AND (
    owner_id=app.actor_id() OR (
      event_type='access' AND recipient_id=app.actor_id()
      AND EXISTS(SELECT 1 FROM app.grants g WHERE g.owner_id=audit_events.owner_id AND g.recipient_id=app.actor_id() AND g.active AND g.expires_at>now())
    )
  )
);

GRANT SELECT ON app.profiles,app.connections,app.invitations,app.memories,app.memory_versions,app.grants,app.audit_events TO connectedmind_app;
GRANT INSERT ON app.invitations,app.memories,app.memory_versions,app.grants,app.audit_events TO connectedmind_app;
GRANT UPDATE(status,updated_at) ON app.connections TO connectedmind_app;
GRANT UPDATE(token_hash,expires_at,delivery_status) ON app.invitations TO connectedmind_app;
GRANT UPDATE(status,current_version,updated_at) ON app.memories TO connectedmind_app;
GRANT UPDATE(active,revoked_at) ON app.grants TO connectedmind_app;
GRANT SELECT ON app.sharing_controls TO connectedmind_app;
GRANT UPDATE(revision) ON app.sharing_controls TO connectedmind_app;

CREATE FUNCTION app.accept_invitation(p_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE invitation app.invitations; actor text; a text; b text; label_a text; label_b text; inverse text; connection_id uuid;
BEGIN
  actor := app.actor_id();
  IF actor IS NULL OR app.actor_email() IS NULL THEN RAISE EXCEPTION 'Unauthenticated' USING ERRCODE='42501'; END IF;
  SELECT * INTO invitation FROM app.invitations
    WHERE token_hash=p_hash AND status='pending' AND expires_at>now() AND recipient_email=app.actor_email()
    FOR UPDATE;
  IF invitation.id IS NULL OR invitation.inviter_id=actor THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='P0002'; END IF;
  inverse := CASE invitation.relationship
    WHEN 'Father' THEN 'Child' WHEN 'Mother' THEN 'Child' WHEN 'Son' THEN 'Parent' WHEN 'Daughter' THEN 'Parent'
    WHEN 'Child' THEN 'Parent' WHEN 'Parent' THEN 'Child' WHEN 'Mentor' THEN 'Mentee' WHEN 'Mentee' THEN 'Mentor'
    WHEN 'Friend' THEN 'Friend' WHEN 'Colleague' THEN 'Colleague' ELSE 'Connection' END;
  IF invitation.inviter_id < actor THEN
    a:=invitation.inviter_id; b:=actor; label_a:=invitation.relationship; label_b:=inverse;
  ELSE
    a:=actor; b:=invitation.inviter_id; label_a:=inverse; label_b:=invitation.relationship;
  END IF;
  INSERT INTO app.connections(user_a,user_b,label_a_to_b,label_b_to_a,status)
    VALUES(a,b,label_a,label_b,'accepted')
    ON CONFLICT(user_a,user_b) DO UPDATE SET status='accepted',label_a_to_b=excluded.label_a_to_b,label_b_to_a=excluded.label_b_to_a,updated_at=now()
    RETURNING id INTO connection_id;
  UPDATE app.invitations SET status='accepted',accepted_by=actor WHERE id=invitation.id;
  INSERT INTO app.sharing_controls(owner_id,recipient_id) VALUES(actor,invitation.inviter_id),(invitation.inviter_id,actor)
    ON CONFLICT(owner_id,recipient_id) DO UPDATE SET revision=app.sharing_controls.revision+1;
  INSERT INTO app.audit_events(owner_id,actor_id,recipient_id,event_type,title,detail)
    VALUES (actor,actor,invitation.inviter_id,'sharing','You accepted a connection','No memories were shared automatically.'),
           (invitation.inviter_id,actor,actor,'sharing','Your invitation was accepted','You can now choose which memories to share.');
  RETURN connection_id;
END $$;
REVOKE ALL ON FUNCTION app.accept_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_invitation(text) TO connectedmind_app;

CREATE FUNCTION app.take_budget(p_kind text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE maximum integer; seconds integer; bucket_id bigint; used integer; actor text;
BEGIN
  actor:=app.actor_id();
  IF actor IS NULL THEN RETURN false; END IF;
  CASE p_kind
    WHEN 'read' THEN maximum:=180; seconds:=60;
    WHEN 'mutation' THEN maximum:=90; seconds:=60;
    WHEN 'query' THEN maximum:=30; seconds:=60;
    WHEN 'invite' THEN maximum:=5; seconds:=3600;
    ELSE RETURN false;
  END CASE;
  bucket_id:=floor(extract(epoch from clock_timestamp())/seconds);
  INSERT INTO app.request_budgets(actor_id,kind,bucket,count) VALUES(actor,p_kind,bucket_id,1)
    ON CONFLICT(actor_id,kind,bucket) DO UPDATE SET count=app.request_budgets.count+1 RETURNING count INTO used;
  RETURN used <= maximum;
END $$;
REVOKE ALL ON FUNCTION app.take_budget(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.take_budget(text) TO connectedmind_app;

-- Runtime roles cannot read credentials, edit old memory versions, forge connections,
-- change audit records, or read private source rows through a received sharing grant.

