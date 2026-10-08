CREATE TABLE public.sso_nonces (
  nonce text PRIMARY KEY,
  member_id text,
  used_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sso_nonces TO service_role;
ALTER TABLE public.sso_nonces ENABLE ROW LEVEL SECURITY;