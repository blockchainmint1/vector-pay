CREATE TABLE public.ach_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid REFERENCES public.crypto_transactions(id) ON DELETE SET NULL,
  reference text,
  action text NOT NULL,
  actor_id uuid REFERENCES auth.users(id),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.ach_access_log TO authenticated;
GRANT ALL ON public.ach_access_log TO service_role;
ALTER TABLE public.ach_access_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read ach access log" ON public.ach_access_log
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TABLE public.ach_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  batch_number integer NOT NULL,
  effective_date date NOT NULL,
  entry_count integer NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0,
  transaction_ids uuid[] NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.ach_batches TO authenticated;
GRANT ALL ON public.ach_batches TO service_role;
ALTER TABLE public.ach_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read ach batches" ON public.ach_batches
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE SEQUENCE IF NOT EXISTS public.ach_batch_number_seq START 1;
GRANT USAGE ON SEQUENCE public.ach_batch_number_seq TO service_role;

ALTER TABLE public.crypto_transactions
  ADD COLUMN IF NOT EXISTS ach_batch_id uuid REFERENCES public.ach_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ach_exported_at timestamptz;