<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Cash-out deposits are credited only via signed proof + on-chain txid read (src/lib/cashout/verify.server.ts, table cashout_transfers with unique chain+txid); never match by amount — one shared deposit address per chain.
- Payout banks are remembered per wallet customer in saved_payout_banks (api_client_id + signed account_ref + matching customer email, sealed); a cash-out never advances to "paying" without a bank on the order — the verifier auto-attaches the saved bank or flags NEEDS BANK and notifies the wallet with status "needs_bank" + checkout_url.

- Wallet orders carry only a private customer ID (account_ref); name, email and mailing address are collected once on checkout into wallet_customers and confirmed by an emailed 6-digit code every visit before any bank step or saved-bank reuse — why: wallets hold no personal data and the code proves email ownership.
- Customer accounts own identity: a wallet customer ID (api_client_id + account_ref) linked via wallet_links maps orders to a VectorPay user (crypto_transactions.customer_user_id); that account's default customer_banks row is the payout bank, and findSavedBank prefers it over legacy saved_payout_banks — why: identity and bank are set once on the account, not per order.
- Wallet linking: the dashboard shows a one-time 8-char code (sha256-hashed, 10 min, single use); the wallet redeems it via signed POST /api/public/{wallet}/link with account_ref — why: the signed-in user proves who they are, the HMAC proves which wallet.
- Cash-out ACH amount is payload.verified_payout_usd (verified deposits minus fee, set when the verifier moves an order to "paying"); never pay usd_amount — why: requested amount can exceed what actually arrived.
- Checkout links can't set or swap a cash-out payout bank on linked-account orders or orders that already have one; checkout email verification counts for 30 minutes only — why: a leaked link must not redirect payouts.
- Wallet partner identity is fixed by the endpoint/secret that verified the request, never by request headers.
- App emails use the server-only AWS SES transport with one recipient per call and no automatic retries; Cloud auth emails retain the managed hook because custom Cloud auth delivery is unsupported.
- Treasury deposit addresses come from public xpubs linked from HME Vault (treasury_xpubs, admin-only, written only via saveVaultPairing), with CASHOUT_DEPOSIT_ADDRESSES as override and SEED only as legacy fallback; saving keys that change an in-use address requires explicit confirmation — why: the site must never need spending keys, and a silent address swap would strand deposits.
- TSD sweep cash-outs (/cash-out): the recovery phrase is used only in the browser to sign the transfer and an ownership proof; servers receive only the address, signed tx and signature, and re-check outputs (sweep-tx.ts checkSignedSweep) before broadcast; that page loads no third-party scripts — why: VectorPay must never hold customer spending keys.
- Sweep pricing lives in src/lib/cashout/sweep-fee.ts and is charged as payload.flat_fee_usd (fee_bps 0), which the deposit verifier subtracts from the payout — why: one payout amount rule everywhere.
- In-wallet bank setup (`src/lib/embed/*`, `/embed/setup`, `POST /api/public/beekeeper/setup`): a signed wallet call makes a 30-minute session (token stored hashed); the form uses no cookies or sign-in, confirms an emailed code, then links the wallet ID and saves the first payout bank only; every linked-account screen, including "You're all set", needs the per-browser proof issued at code confirmation, and the bank step never replaces an existing bank; on public hosts `/embed/setup` is the only page with `frame-ancestors https://beekeeper.money` and every other page denies framing, while recognised editor previews allow only the editor origins (`src/lib/frame-policy.ts`); the form loads no tracking script and ignores parent messages; `wallet_links.setup_wallet` is written only by the session that creates the link and never filled in or replaced by a later session — why: a leaked setup address or customer ID must not expose account or bank details, claim wallet ownership or redirect payouts.
