# Customer accounts + wallet linking

## Link direction (recommendation)
**VectorPay shows the code, Beekeeper scans it.** This is the standard "pair a device" pattern, the same one used for WhatsApp Web and for connecting TV apps.
- The customer is already signed in to VectorPay, so we know exactly who they are.
- Beekeeper proves which wallet it is by sending its private customer ID (`account_ref`) in a signed request.
- The code lasts 10 minutes and works once, so a screenshot is useless afterwards.
- Most people will be on one phone, so the QR also comes with an 8-character code to type in, plus a "Open in Beekeeper" button. All three do the same thing.

## What the customer sees

### 1. Create account (vector-pay.com/account)
1. Enter email. We send a sign-in link (the same kind admins use, no passwords).
2. "Tell us about you": full name and mailing address. Asked only once.
3. "Connect your payout bank" through Plaid. We store it encrypted, and it becomes the default bank.
4. "Link your wallet": a QR code, an 8-character code and an "Open in Beekeeper" button. The page updates by itself to "Linked to Beekeeper" once the wallet confirms.

### 2. Account dashboard (vector-pay.com/account)
- **Overview:** linked wallets, default bank, the last few cash-outs and buys, any order that needs attention.
- **Activity:** every order, with status, amounts, fee, network and on-chain link, plus a detail view showing the progress tracker. Search and filter by buy or sell.
- **Banks:** list of linked banks (name, type, ending in 1234), set as default, remove, add another (Plaid).
- **Wallets:** linked wallets with the date linked, unlink, and link another (new QR).
- **Profile:** name, email, mailing address (editable).
- Sign out.

### 3. Admin
- A new **Customers** tab: each customer with their wallets, banks and full order history, plus a search box.
- Orders show the customer's name and link to their customer page.

## What changes for Beekeeper (note for them)
- New signed endpoint: `POST /api/public/beekeeper/link` with `{ code, account_ref }`. The reply is `{ linked: true, customer: { first_name }, payout_bank: { institution, mask } }`.
- New signed endpoint: `GET /api/public/beekeeper/link?account_ref=…` to check whether this wallet is linked.
- Once linked, cash-out orders need no checkout page. The order reply says `bank_required: false` and gives the bank, and the wallet just sends.
- Not linked yet: the order reply gives `link_required: true` and a `signup_url`.

## Scope for this build
- The account sign-up, the dashboard, linking and the admin Customers tab.
- Existing orders and today's checkout keep working for wallets that aren't linked. We remove the old flow later, once Beekeeper has switched.
- Not in this build: ID checks and per-customer deposit addresses (separate decision, raised in my earlier message).

## Technical details
- Auth: the existing email sign-in links (Supabase OTP). `/auth` serves admins and customers, and after sign-in non-admins land on `/account`. Admin access stays role-gated.
- New tables, with grants and RLS for the user's own rows only:
  - `customer_profiles`: user_id PK, full_name, email, address fields.
  - `customer_banks`: id, user_id, institution, mask, subtype, routing_last4, holder_names, sealed_bank, is_default, revoked_at. There is no client SELECT, because `sealed_bank` is read only by server functions.
  - `wallet_links`: user_id, api_client_id, account_ref, linked_at, revoked_at, unique among active links on (api_client_id, account_ref).
  - `wallet_link_codes`: code_hash, user_id, expires_at, used_at.
  - `crypto_transactions.customer_user_id`, filled in when a linked account_ref places an order.
- Server functions use `requireSupabaseAuth`. Bank sealing reuses `plaid.server.ts`. Activity reads go through server functions filtered by `customer_user_id`.
- Link endpoint: HMAC with each wallet's existing secret, sha256 code hash, 10-minute expiry, single use, 5 attempts per code.
- Existing `wallet_customers` and `saved_payout_banks` rows are migrated into the new tables, keyed by email, when that customer signs up.
- Partner order handler: a linked account_ref attaches `customer_user_id` and the default bank (sealed) to the order, and skips the identity and checkout steps.
- QR rendered with `qrcode` client-side. Deep link: `beekeeper://link-vectorpay?code=…`, scheme to be confirmed with Beekeeper.
- Routes: `/account` (public sign-up and sign-in entry), `/_authenticated/account/*` (dashboard tabs), `/api/public/beekeeper/link`.
