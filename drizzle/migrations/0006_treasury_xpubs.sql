CREATE TABLE public.treasury_xpubs (
  chain text PRIMARY KEY CHECK (chain IN ('txc','evm','tron')),
  xpub text NOT NULL,
  path text NOT NULL,
  fingerprint text,
  address text NOT NULL,
  added_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.treasury_xpubs TO authenticated;
GRANT ALL ON public.treasury_xpubs TO service_role;
ALTER TABLE public.treasury_xpubs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read treasury xpubs" ON public.treasury_xpubs
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));