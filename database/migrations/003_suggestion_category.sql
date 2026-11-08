-- Correct an AI classification during review without changing a published fact.
GRANT UPDATE(category) ON app.memories TO connectedmind_app;
CREATE FUNCTION app.protect_confirmed_category() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.category IS DISTINCT FROM OLD.category AND OLD.status<>'suggested' THEN
    RAISE EXCEPTION 'Only an unconfirmed suggestion can be reclassified' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.protect_confirmed_category() FROM PUBLIC;
CREATE TRIGGER protect_confirmed_category BEFORE UPDATE OF category ON app.memories
FOR EACH ROW EXECUTE FUNCTION app.protect_confirmed_category();
