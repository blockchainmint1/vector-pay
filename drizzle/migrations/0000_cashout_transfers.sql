CREATE TABLE public.cashout_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES public.crypto_transactions(id) ON DELETE CASCADE,
  chain text NOT NULL,
  asset text NOT NULL,
  from_address text,
  to_address text,
  txid text,
  claimed_usd numeric,
  claimed_amount numeric,
  proof_message text,
  proof_signature text,
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  credited_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cashout_transfers_chain_txid_uniq ON public.cashout_transfers (chain, lower(txid)) WHERE txid IS NOT NULL;
CREATE INDEX cashout_transfers_tx_idx ON public.cashout_transfers (transaction_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cashout_transfers TO authenticated;
GRANT ALL ON public.cashout_transfers TO service_role;
ALTER TABLE public.cashout_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage cashout transfers" ON public.cashout_transfers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER cashout_transfers_set_updated_at BEFORE UPDATE ON public.cashout_transfers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();