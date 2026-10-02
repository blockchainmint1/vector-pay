CREATE TABLE public.customer_profiles (
  user_id uuid PRIMARY KEY,
  full_name text NOT NULL,
  email text NOT NULL,
  address_line1 text NOT NULL,
  address_line2 text,
  city text NOT NULL,
  state text NOT NULL,
  postal_code text NOT NULL,
  country text NOT NULL DEFAULT 'US',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.customer_profiles TO authenticated;
GRANT ALL ON public.customer_profiles TO service_role;
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own profile read" ON public.customer_profiles FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Own profile insert" ON public.customer_profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own profile update" ON public.customer_profiles FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER customer_profiles_set_updated_at BEFORE UPDATE ON public.customer_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.customer_banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  institution text,
  mask text NOT NULL,
  subtype text,
  routing_last4 text,
  holder_names text[] NOT NULL DEFAULT '{}',
  sealed_bank text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_banks_user_idx ON public.customer_banks(user_id);
GRANT ALL ON public.customer_banks TO service_role;
ALTER TABLE public.customer_banks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read customer banks" ON public.customer_banks FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
GRANT SELECT ON public.customer_banks TO authenticated;
CREATE TRIGGER customer_banks_set_updated_at BEFORE UPDATE ON public.customer_banks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.wallet_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  api_client_id uuid NOT NULL REFERENCES public.api_clients(id),
  account_ref text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX wallet_links_active_uidx ON public.wallet_links(api_client_id, account_ref) WHERE revoked_at IS NULL;
CREATE INDEX wallet_links_user_idx ON public.wallet_links(user_id);
GRANT SELECT ON public.wallet_links TO authenticated;
GRANT ALL ON public.wallet_links TO service_role;
ALTER TABLE public.wallet_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own wallet links read" ON public.wallet_links FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.wallet_link_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  code_hash text NOT NULL UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  link_id uuid REFERENCES public.wallet_links(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.wallet_link_codes TO service_role;
ALTER TABLE public.wallet_link_codes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.crypto_transactions ADD COLUMN customer_user_id uuid;
CREATE INDEX crypto_transactions_customer_user_idx ON public.crypto_transactions(customer_user_id);