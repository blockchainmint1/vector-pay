CREATE TABLE public.saved_payout_banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  api_client_id uuid NOT NULL REFERENCES public.api_clients(id) ON DELETE CASCADE,
  account_ref text NOT NULL,
  institution text,
  mask text NOT NULL,
  subtype text,
  routing_last4 text,
  holder_names text[] NOT NULL DEFAULT '{}',
  sealed_bank text NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (api_client_id, account_ref)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_payout_banks TO authenticated;
GRANT ALL ON public.saved_payout_banks TO service_role;
ALTER TABLE public.saved_payout_banks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage saved payout banks" ON public.saved_payout_banks
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
CREATE TRIGGER saved_payout_banks_set_updated_at BEFORE UPDATE ON public.saved_payout_banks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();