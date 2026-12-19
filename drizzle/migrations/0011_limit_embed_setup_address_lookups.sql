ALTER TABLE public.embed_setup_sessions
  ADD COLUMN address_suggests integer NOT NULL DEFAULT 0,
  ADD COLUMN address_details integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.embed_setup_address_lookup(_session_id uuid, _kind text, _max integer)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  hit uuid;
BEGIN
  IF _max IS NULL OR _max < 1 THEN
    RETURN false;
  END IF;
  IF _kind = 'suggest' THEN
    UPDATE public.embed_setup_sessions
       SET address_suggests = address_suggests + 1
     WHERE id = _session_id
       AND address_suggests < _max
       AND revoked_at IS NULL AND completed_at IS NULL AND verified_at IS NULL
       AND expires_at > now()
    RETURNING id INTO hit;
  ELSIF _kind = 'details' THEN
    UPDATE public.embed_setup_sessions
       SET address_details = address_details + 1
     WHERE id = _session_id
       AND address_details < _max
       AND revoked_at IS NULL AND completed_at IS NULL AND verified_at IS NULL
       AND expires_at > now()
    RETURNING id INTO hit;
  ELSE
    RETURN false;
  END IF;
  RETURN hit IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.embed_setup_address_lookup(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.embed_setup_address_lookup(uuid, text, integer) TO service_role;