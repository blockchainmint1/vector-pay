ALTER TABLE public.wallet_links ADD COLUMN IF NOT EXISTS setup_wallet text;

CREATE TABLE public.embed_setup_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  api_client_id uuid NOT NULL REFERENCES public.api_clients(id),
  account_ref text NOT NULL,
  wallet_address text NOT NULL,
  user_id uuid,
  email text,
  pending_profile jsonb,
  code_hash text,
  code_expires_at timestamptz,
  code_attempts integer NOT NULL DEFAULT 0,
  codes_sent integer NOT NULL DEFAULT 0,
  proof_hash text,
  verified_at timestamptz,
  completed_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX embed_setup_sessions_ref_idx ON public.embed_setup_sessions (api_client_id, account_ref);

GRANT ALL ON public.embed_setup_sessions TO service_role;
ALTER TABLE public.embed_setup_sessions ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only server code (service role) reads or writes setup sessions.

CREATE OR REPLACE FUNCTION public.user_id_by_email(_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM auth.users WHERE lower(email) = lower(_email) ORDER BY created_at LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_id_by_email(text) TO service_role;