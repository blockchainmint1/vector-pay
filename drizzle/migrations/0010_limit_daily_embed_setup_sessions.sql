CREATE INDEX embed_setup_sessions_daily_idx
  ON public.embed_setup_sessions (api_client_id, account_ref, created_at DESC);

CREATE OR REPLACE FUNCTION public.embed_setup_create_session(
  _token_hash text,
  _api_client_id uuid,
  _account_ref text,
  _wallet_address text,
  _user_id uuid,
  _expires_at timestamptz,
  _max_daily integer
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  recent integer;
BEGIN
  -- Serialize starts for one wallet customer across every server instance.
  PERFORM pg_advisory_xact_lock(hashtext(_api_client_id::text || ':' || _account_ref));

  SELECT count(*) INTO recent
  FROM public.embed_setup_sessions
  WHERE api_client_id = _api_client_id
    AND account_ref = _account_ref
    AND created_at > now() - interval '24 hours';
  IF recent >= _max_daily THEN
    RETURN 'daily_limit';
  END IF;

  -- A rejected start must not close a customer's working setup window.
  UPDATE public.embed_setup_sessions
  SET revoked_at = now()
  WHERE api_client_id = _api_client_id
    AND account_ref = _account_ref
    AND revoked_at IS NULL
    AND completed_at IS NULL;

  INSERT INTO public.embed_setup_sessions (
    token_hash,
    api_client_id,
    account_ref,
    wallet_address,
    user_id,
    expires_at
  ) VALUES (
    _token_hash,
    _api_client_id,
    _account_ref,
    _wallet_address,
    _user_id,
    _expires_at
  );
  RETURN 'ok';
END;
$function$;

REVOKE ALL ON FUNCTION public.embed_setup_create_session(text, uuid, text, text, uuid, timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.embed_setup_create_session(text, uuid, text, text, uuid, timestamptz, integer) TO service_role;