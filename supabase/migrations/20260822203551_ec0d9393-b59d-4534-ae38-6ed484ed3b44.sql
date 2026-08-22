CREATE TABLE public.api_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  key_prefix text NOT NULL UNIQUE,
  key_hash text NOT NULL,
  callback_url text,
  callback_secret text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_clients TO authenticated;
GRANT ALL ON public.api_clients TO service_role;
ALTER TABLE public.api_clients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage api clients"
ON public.api_clients FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.fee_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_ref text NOT NULL UNIQUE,
  label text,
  fee_bps integer NOT NULL DEFAULT 0 CHECK (fee_bps >= 0 AND fee_bps <= 10000),
  discount_bps integer NOT NULL DEFAULT 0 CHECK (discount_bps >= 0 AND discount_bps <= 10000),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.fee_tiers TO authenticated;
GRANT ALL ON public.fee_tiers TO service_role;
ALTER TABLE public.fee_tiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage fee tiers"
ON public.fee_tiers FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER fee_tiers_set_updated_at
BEFORE UPDATE ON public.fee_tiers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.crypto_transactions
  ADD COLUMN account_ref text,
  ADD COLUMN fee_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN discount_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN api_client_id uuid REFERENCES public.api_clients(id) ON DELETE SET NULL,
  ADD COLUMN status_history jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX crypto_transactions_account_ref_idx ON public.crypto_transactions (account_ref);