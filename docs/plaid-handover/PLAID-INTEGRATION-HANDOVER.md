# Plaid Integration Handover (Beekeeper → VectorPay)

Everything Beekeeper built for Plaid-based bank linking, balance/risk gating, and
ACH-style settlement, before we moved to the handoff model. VectorPay now owns
this layer; this document plus `code/` is the full transfer.

Stack of origin: TanStack Start (React 19, Vite), server logic in
`createServerFn` handlers running on a Cloudflare Worker runtime. All Plaid calls
are plain `fetch` against the Plaid REST API — no Node SDK (the SDK is not
Worker-safe). If your project is Node-based, the same code works unchanged.

---

## 1. Plaid account setup

Products to enable on the Plaid dashboard for the client ID you use:

| Product | Why |
| --- | --- |
| `auth` | account + routing numbers for ACH debit/credit |
| `balance` | real-time available balance before accepting an order |
| `identity` | name match between bank owner and order name |
| `transfer` (optional) | if Plaid moves the money instead of your own ACH processor |
| `signal` (optional) | ACH return-risk score, useful for instant-delivery decisions |

Dashboard configuration:
- **Allowed redirect URIs** — add your app origin (e.g.
  `https://<your-app>.lovable.app/`) for OAuth banks (Chase, Wells Fargo…).
  Without this, big-bank links fail with `INVALID_FIELD redirect_uri`.
- **Webhook URL** — a public POST endpoint, e.g.
  `https://<your-app>/api/public/plaid/webhook`. Needed for
  `TRANSFER_EVENTS_UPDATE` and item error notices.
- **Environments** — `sandbox` → `production`. There is no separate
  `development` host anymore for new accounts; keep the env name configurable.

## 2. Secrets / env vars

| Name | Value |
| --- | --- |
| `PLAID_CLIENT_ID` | Plaid client id |
| `PLAID_SECRET` | environment-specific secret (sandbox vs production differ) |
| `PLAID_ENV` | `sandbox` \| `production` |
| `PLAID_OPTIONAL_PRODUCTS` | comma list, e.g. `signal,transfer` — requested as `optional_products` so a missing entitlement never hard-fails Link creation |
| `TOPUP_RECORD_SECRET` | 32-byte hex/base64 key used to AES-256-GCM seal order records (bank tokens, account numbers) before they are stored or logged |
| `CASHOUT_DEPOSIT_ADDRESSES` | JSON map of chain → treasury deposit address, for the sell side |

All read inside handlers (`env("X")`), never at module scope — Worker env is
injected per request.

## 3. Server flow — BUY (fiat → crypto)

1. `POST /link/token/create`
   - `user.client_user_id` = a stable pseudonymous id (we used the wallet vault
     fingerprint, never the mnemonic).
   - `products: ["auth"]`, `optional_products` from env, `country_codes: ["US"]`,
     `language: "en"`, `redirect_uri` when set.
   - Retry once without `optional_products` if Plaid rejects entitlements.
2. Client opens Plaid Link with that token, returns a `public_token`.
3. `POST /item/public_token/exchange` → `access_token` (server-only, sealed at
   rest with `TOPUP_RECORD_SECRET`; never sent to the browser).
4. Bank summary + gate checks, all server-side:
   - `/auth/get` → account mask, subtype, routing/account (kept sealed).
   - `/accounts/balance/get` → `available` balance.
   - `/identity/get` → owner names.
   - `/institutions/get_by_id` → display name.
5. **Confidence gate** (`GateCheck[]`, each `pass` | `warn` | `fail`):
   - account subtype must be `checking` or `savings` (`fail` otherwise);
   - available balance ≥ order total incl. fee (`fail`), ≥ 1.5× (`pass`);
   - identity name fuzzy-matches the order name (`warn` on mismatch);
   - institution not on a deny list;
   - optional Plaid Signal score threshold.
   Any `fail` blocks the order; `warn` routes to manual review.
6. Order record created with status `pending` → `funding` → `settled` /
   `returned`, sealed and persisted. Fee: **1% of the fiat amount**. Limits we
   used: **$25 min, $1,000 max** self-serve, larger tickets to the trade desk.
7. Settlement: either Plaid Transfer (`/transfer/authorization/create` then
   `/transfer/create`) or hand the sealed routing/account to your ACH processor.
   Crypto is delivered only after funds clear (1–3 business days), or instantly
   under a risk budget if Signal is green.

## 4. Server flow — SELL (crypto → fiat)

Mirror image:
1. Same Link + `/auth/get` + `/identity/get`, but no balance gate — you are
   crediting the account. Name match matters more here (`fail` on mismatch is
   reasonable for payouts).
2. Quote the crypto amount, show the treasury deposit address for the chosen
   chain from `CASHOUT_DEPOSIT_ADDRESSES`.
3. Customer sends crypto; client reports the txid (`reportCashOutTx`).
4. Server confirms on-chain (N confirmations), then ACH credit to the linked
   account. Statuses: `awaiting_deposit` → `confirming` → `paying` → `paid`.

## 5. Security rules we enforced

- Access tokens, routing and account numbers are **never** returned to the
  client. Only mask, institution name, subtype, and gate results cross the wire.
- Everything persisted is AES-256-GCM sealed with `TOPUP_RECORD_SECRET`
  (random 12-byte IV per record, IV prepended to the ciphertext).
- Plaid webhook handler must verify the `Plaid-Verification` JWT
  (`/webhook_verification_key/get`, ES256, `kid` from the JWT header) before
  trusting any payload.
- Input validated with Zod at every server-function boundary.
- No PII in logs — log order ids and gate outcomes only.

## 6. Failure modes worth knowing

| Symptom | Cause |
| --- | --- |
| `INVALID_FIELD redirect_uri` | redirect URI not registered in dashboard |
| `PRODUCTS_NOT_SUPPORTED` on Link create | entitlement missing → move it to `optional_products` |
| `PRODUCT_NOT_READY` on `/auth/get` | called too early; retry with backoff |
| `ITEM_LOGIN_REQUIRED` later | re-auth via Link update mode |
| balance looks stale | `/accounts/balance/get` forces a refresh; `/accounts/get` does not |
| works in sandbox, 400 in production | production secret is a different value; also production requires app approval |

## 7. Code in `code/`

Filenames flattened from their original paths (`__` = `/`):

| File | Contents |
| --- | --- |
| `lib__topup__plaid.server.ts` | Plaid REST wrapper, env/host resolution, link-token create, auth/balance/identity/institution fetches, AES-GCM seal/unseal |
| `lib__topup__plaid.orchestrator.server.ts` | buy-side orchestration: exchange, bank summary, confidence gate, order build |
| `lib__topup__plaid.functions.ts` | `createServerFn` endpoints: status, link token, verify bank, submit order |
| `lib__topup__plaid-link.ts` | client-side Plaid Link script loader + open flow |
| `lib__topup__types.ts` | `BankSummary`, `GateCheck`, `TopUpConfidence`, `TopUpOrderRecord` |
| `lib__topup__orders.ts` / `lib__payout__orders.ts` | local order history model |
| `lib__topup__packages.ts` | fiat amount presets and fee math |
| `lib__payout__cashout.server.ts` | sell-side: deposit addresses, payout gate, on-chain confirm, status machine |
| `lib__payout__cashout.functions.ts` | server fns: status, verify payout bank, submit order, report tx |
| `lib__payout__cashout.ts` / `lib__payout__types.ts` | shared sell-side model |
| `components__topup__TopUpWizard.tsx` | full buy UI: amount → bank link → gate review → confirm |
| `components__cashout__CashOutWizard.tsx` | full sell UI: amount → bank link → deposit → txid report |

Deleted from Beekeeper; recovered verbatim from git history at the last commit
that contained them.

## 8. What Beekeeper does now

Beekeeper only starts an order (side, USD amount, asset, chain, destination
address, name, email, accepted disclaimers), signs it
(`X-Beekeeper-Signature: sha256=<HMAC-SHA256 of the raw JSON body>` keyed with
`BEEKEEPER_WEBHOOK_SECRET`), POSTs it to VectorPay's webhook, and redirects the
customer to `VECTORPAY_CHECKOUT_URL?order_id=…`. Identity, bank linking,
pricing, and settlement are all yours.
