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
