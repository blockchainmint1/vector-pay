CREATE TYPE public.app_role AS ENUM ('admin', 'staff');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE POLICY "Users can read their own roles"
ON public.user_roles FOR SELECT TO authenticated
USING (user_id = auth.uid());

CREATE POLICY "Admins can read all roles"
ON public.user_roles FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE TYPE public.crypto_tx_direction AS ENUM ('topup', 'cashout');
CREATE TYPE public.crypto_tx_status AS ENUM ('pending', 'completed', 'failed', 'cancelled');

CREATE TABLE public.crypto_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  direction public.crypto_tx_direction NOT NULL,
  status public.crypto_tx_status NOT NULL DEFAULT 'pending',
  merchant_name text NOT NULL,
  merchant_email text,
  asset text NOT NULL DEFAULT 'USDT',
  asset_amount numeric(24,8) NOT NULL DEFAULT 0,
  usd_amount numeric(18,2) NOT NULL DEFAULT 0,
  rate numeric(24,8),
  fee_usd numeric(18,2) NOT NULL DEFAULT 0,
  external_reference text,
  source text NOT NULL DEFAULT 'manual',
  notes text,
  payload jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX crypto_transactions_source_reference_key
  ON public.crypto_transactions (source, external_reference)
  WHERE external_reference IS NOT NULL;

CREATE INDEX crypto_transactions_occurred_at_idx
  ON public.crypto_transactions (occurred_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crypto_transactions TO authenticated;
GRANT ALL ON public.crypto_transactions TO service_role;
ALTER TABLE public.crypto_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read crypto transactions"
ON public.crypto_transactions FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert crypto transactions"
ON public.crypto_transactions FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update crypto transactions"
ON public.crypto_transactions FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete crypto transactions"
ON public.crypto_transactions FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER crypto_transactions_set_updated_at
BEFORE UPDATE ON public.crypto_transactions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();