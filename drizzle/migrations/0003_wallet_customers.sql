CREATE TABLE public.wallet_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  api_client_id uuid NOT NULL REFERENCES public.api_clients(id) ON DELETE CASCADE,
  account_ref text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  email_verified_at timestamptz,
  address_line1 text NOT NULL,
  address_line2 text,
  city text NOT NULL,
  state text NOT NULL,
  postal_code text NOT NULL,
  country text NOT NULL DEFAULT 'US',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (api_client_id, account_ref)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_customers TO authenticated;
GRANT ALL ON public.wallet_customers TO service_role;
ALTER TABLE public.wallet_customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage wallet customers" ON public.wallet_customers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER wallet_customers_set_updated_at BEFORE UPDATE ON public.wallet_customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.checkout_email_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES public.crypto_transactions(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL,
  pending_profile jsonb,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.checkout_email_codes TO service_role;
ALTER TABLE public.checkout_email_codes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.crypto_transactions ADD COLUMN customer_verified_at timestamptz,
  ADD COLUMN wallet_customer_id uuid REFERENCES public.wallet_customers(id);