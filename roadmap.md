# Roadmap
- [x] Move order updates, checkout codes, and contact messages to AWS SES; preserve Honest Money sign-in and managed Cloud auth.
- [ ] External security review of SES change before publication (auditor).
- [x] Beekeeper cash-out: record signed transfers, verify signature + chain, admin Deposits view, status updates to Beekeeper
- [ ] NACHA credit (payout) export for cash-outs — manual payout via Reveal ACH meanwhile
- [ ] Paste admin deposit addresses into Beekeeper CASHOUT_DEPOSIT_ADDRESSES (user)
- [x] Derive deposit addresses from SEED; show them in admin to paste into Beekeeper
- [x] Link HME Vault watch-only xpubs in admin (scan or paste) so SEED can be deleted
- [ ] Delete the SEED secret after vault keys are saved and addresses show "from HME Vault" (Bobby)
- [ ] Beekeeper: read `payout_bank`/`bank_required` from the order response; only release coins once a bank is on file; handle `needs_bank` status updates (send customer to checkout_url).
- [ ] Live test: first cash-out links bank via Plaid; second cash-out shows "Send to account ending in …".

- [ ] Beekeeper: build "Link VectorPay" scanner + call /api/public/beekeeper/link (blocked on Beekeeper)
- [ ] Retire per-order checkout identity step once wallets link accounts
- [x] TSD sweep cash-out at /cash-out (browser-only seed signing, 1 free ACH per Sun–Sat week, $5 after, no 1%)
- [ ] Live test TSD sweep with a funded wallet holding a little TXC for network fees (Bobby)
- [ ] External security review of TSD sweep page before publication (auditor)
