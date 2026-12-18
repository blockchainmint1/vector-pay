CREATE TABLE public.embed_setup_code_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email_hash text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('send', 'attempt')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX embed_setup_code_events_lookup_idx
  ON public.embed_setup_code_events (email_hash, event_type, created_at DESC);

GRANT ALL ON public.embed_setup_code_events TO service_role;
ALTER TABLE public.embed_setup_code_events ENABLE ROW LEVEL SECURITY;
-- No policies: only the two server-only functions below use this event log.

CREATE OR REPLACE FUNCTION public.embed_setup_send_code(
  _session_id uuid,
  _email text,
  _email_hash text,
  _pending_profile jsonb,
  _code_hash text,
  _code_expires_at timestamptz,
  _max_session integer,
  _max_email integer
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  s public.embed_setup_sessions%ROWTYPE;
  recent integer;
BEGIN
  -- Serialize changes for one email without storing that email in the event log.
  PERFORM pg_advisory_xact_lock(hashtext(_email_hash));

  SELECT * INTO s
  FROM public.embed_setup_sessions
  WHERE id = _session_id
  FOR UPDATE;
  IF NOT FOUND OR s.revoked_at IS NOT NULL OR s.expires_at <= now() THEN
    RETURN 'expired';
  END IF;
  IF s.codes_sent >= _max_session THEN
    RETURN 'session_limit';
  END IF;

  SELECT count(*) INTO recent
  FROM public.embed_setup_code_events
  WHERE email_hash = _email_hash
    AND event_type = 'send'
    AND created_at > now() - interval '1 hour';
  IF recent >= _max_email THEN
    RETURN 'email_limit';
  END IF;

  UPDATE public.embed_setup_sessions
  SET email = _email,
      pending_profile = _pending_profile,
      code_hash = _code_hash,
      code_expires_at = _code_expires_at,
      code_attempts = 0,
      codes_sent = codes_sent + 1
  WHERE id = _session_id;

  INSERT INTO public.embed_setup_code_events (email_hash, event_type)
  VALUES (_email_hash, 'send');
  RETURN 'ok';
END;
$function$;

REVOKE ALL ON FUNCTION public.embed_setup_send_code(uuid, text, text, jsonb, text, timestamptz, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.embed_setup_send_code(uuid, text, text, jsonb, text, timestamptz, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.embed_setup_code_attempt(
  _session_id uuid,
  _email_hash text,
  _expected_code_hash text,
  _max_session integer,
  _max_email integer
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  s public.embed_setup_sessions%ROWTYPE;
  recent integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(_email_hash));

  SELECT * INTO s
  FROM public.embed_setup_sessions
  WHERE id = _session_id
  FOR UPDATE;
  IF NOT FOUND OR s.revoked_at IS NOT NULL OR s.expires_at <= now()
     OR s.email IS NULL OR s.code_hash IS NULL OR s.code_expires_at IS NULL
     OR s.code_expires_at <= now() OR s.code_hash IS DISTINCT FROM _expected_code_hash THEN
    RETURN 'expired';
  END IF;
  IF s.code_attempts >= _max_session THEN
    RETURN 'session_limit';
  END IF;

  SELECT count(*) INTO recent
  FROM public.embed_setup_code_events
  WHERE email_hash = _email_hash
    AND event_type = 'attempt'
    AND created_at > now() - interval '10 minutes';
  IF recent >= _max_email THEN
    RETURN 'email_limit';
  END IF;

  UPDATE public.embed_setup_sessions
  SET code_attempts = code_attempts + 1
  WHERE id = _session_id;

  INSERT INTO public.embed_setup_code_events (email_hash, event_type)
  VALUES (_email_hash, 'attempt');
  RETURN 'ok';
END;
$function$;

REVOKE ALL ON FUNCTION public.embed_setup_code_attempt(uuid, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.embed_setup_code_attempt(uuid, text, text, integer, integer) TO service_role;