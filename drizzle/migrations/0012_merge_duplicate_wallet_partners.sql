-- A wallet that signs its requests is meant to have ONE partner row. A lookup
-- bug created a fresh row on almost every request, so links, saved banks and
-- setup sessions ended up scattered across many rows that never found each other.
-- This folds every duplicate into the oldest row and stops new ones forming.
DO $$
DECLARE
  pname text;
  canon uuid;
BEGIN
  FOR pname IN
    SELECT name FROM public.api_clients WHERE key_prefix LIKE 'sig\_%' GROUP BY name HAVING count(*) > 1
  LOOP
    SELECT id INTO canon FROM public.api_clients
      WHERE name = pname AND key_prefix LIKE 'sig\_%'
      ORDER BY (callback_secret IS NULL), created_at, id LIMIT 1;

    CREATE TEMP TABLE _grp ON COMMIT DROP AS
      SELECT id FROM public.api_clients WHERE name = pname AND key_prefix LIKE 'sig\_%';

    -- One customer record per wallet: keep the most recently updated.
    DELETE FROM public.wallet_customers w USING (
      SELECT id, row_number() OVER (PARTITION BY account_ref ORDER BY updated_at DESC, id) AS rn
      FROM public.wallet_customers WHERE api_client_id IN (SELECT id FROM _grp)
    ) r WHERE w.id = r.id AND r.rn > 1;
    UPDATE public.wallet_customers SET api_client_id = canon
      WHERE api_client_id IN (SELECT id FROM _grp) AND api_client_id <> canon;

    -- One saved bank per wallet: prefer one that is not revoked, then the newest.
    DELETE FROM public.saved_payout_banks b USING (
      SELECT id, row_number() OVER (PARTITION BY account_ref ORDER BY (revoked_at IS NOT NULL), updated_at DESC, id) AS rn
      FROM public.saved_payout_banks WHERE api_client_id IN (SELECT id FROM _grp)
    ) r WHERE b.id = r.id AND r.rn > 1;
    UPDATE public.saved_payout_banks SET api_client_id = canon
      WHERE api_client_id IN (SELECT id FROM _grp) AND api_client_id <> canon;

    -- One active link per wallet: the newest stays active, older ones are closed (kept as history).
    UPDATE public.wallet_links l SET revoked_at = now() FROM (
      SELECT id, row_number() OVER (PARTITION BY account_ref ORDER BY linked_at DESC, id) AS rn
      FROM public.wallet_links WHERE api_client_id IN (SELECT id FROM _grp) AND revoked_at IS NULL
    ) r WHERE l.id = r.id AND r.rn > 1;
    UPDATE public.wallet_links SET api_client_id = canon
      WHERE api_client_id IN (SELECT id FROM _grp) AND api_client_id <> canon;

    UPDATE public.embed_setup_sessions SET api_client_id = canon
      WHERE api_client_id IN (SELECT id FROM _grp) AND api_client_id <> canon;
    UPDATE public.crypto_transactions SET api_client_id = canon
      WHERE api_client_id IN (SELECT id FROM _grp) AND api_client_id <> canon;

    -- If any other table still points at a duplicate, this fails and nothing above is kept.
    DELETE FROM public.api_clients WHERE id IN (SELECT id FROM _grp) AND id <> canon;
    DROP TABLE _grp;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS api_clients_signed_partner_name_uidx
  ON public.api_clients (name) WHERE key_prefix LIKE 'sig\_%';
