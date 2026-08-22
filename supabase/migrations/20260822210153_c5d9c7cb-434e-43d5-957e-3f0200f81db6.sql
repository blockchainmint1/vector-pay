ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'verifying';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'debit_submitted';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'returned';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'settled';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'awaiting_deposit';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'confirming';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'paying';
ALTER TYPE public.crypto_tx_status ADD VALUE IF NOT EXISTS 'paid';

ALTER TABLE public.crypto_transactions
  ADD COLUMN IF NOT EXISTS chain text,
  ADD COLUMN IF NOT EXISTS destination_address text,
  ADD COLUMN IF NOT EXISTS deposit_address text,
  ADD COLUMN IF NOT EXISTS onchain_txid text,
  ADD COLUMN IF NOT EXISTS bank_summary jsonb,
  ADD COLUMN IF NOT EXISTS gate_checks jsonb,
  ADD COLUMN IF NOT EXISTS risk_decision text,
  ADD COLUMN IF NOT EXISTS sealed_bank text,
  ADD COLUMN IF NOT EXISTS bank_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS authorized_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_disclaimers jsonb;

CREATE INDEX IF NOT EXISTS crypto_transactions_external_reference_idx
  ON public.crypto_transactions (external_reference);