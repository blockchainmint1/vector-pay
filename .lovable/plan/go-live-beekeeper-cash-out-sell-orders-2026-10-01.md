# Go live: Beekeeper cash-out (sell) orders

## How Beekeeper works (from its code)
- Every customer sends crypto to **one shared VectorPay deposit address per chain**. Beekeeper keeps these addresses in its own settings.
- Assets: TSD on TEXITcoin, USDC/USDT on Ethereum, Base and BNB Chain, and USDT on TRON. Orders are $1 to $1,000, with a 1% fee (0% for NectarPay merchants).
- Each sell order includes a list of **transfers**. Each transfer has the chain, asset, sending address, transaction IDs, and a **signed message** that proves the customer controls the sending address.
- We match deposits to customers by **transaction ID plus signature, never by amount**. We pay out the amount actually received on the blockchain, not the wallet's estimate.
- Beekeeper wants status updates sent to its own listener, signed with the Beekeeper secret.

## What I'll build
1. **Accept the full sell order.** Store the transfers list, merchant ID, cancel link and accepted disclosures. Fix the partner-name mismatch (Beekeeper sends "BeeKeeper") so orders don't create a duplicate partner.
2. **Verify each transfer automatically:**
   - Rebuild the signed message and require an exact match with this order's reference.
   - Check the signature. Ethereum, Base and BNB use the standard wallet signature. TEXITcoin uses a Bitcoin-style signature with the TEXITcoin prefix.
   - Look up each transaction ID on its blockchain. Confirm it is the right token, sent from the signed address to our deposit address, and record the amount received.
   - Keep a list of used transaction IDs so the same deposit can't be credited to two orders.
   - TSD orders with no transaction IDs: credit unclaimed TSD from the signed address that arrived after the order was created.
3. **Order statuses:** awaiting deposit → confirming → verified (credited amount known) → payout sent → paid. A transfer that fails verification is flagged for review and not credited.
4. **Admin console:** a "Deposits" view on each cash-out showing every transfer with a pass/fail per check, the credited amount, and the payout due to the customer's linked bank. Includes a "Re-check chain" button and "Mark payout sent / paid".
5. **Status updates to Beekeeper:** signed messages sent to its listener on every status change (reference, status, short detail, payout amount).
6. **Payout:** a cash-out sends money *to* the customer, so add it as a credit entry next to the existing bank-debit file export. You can also pay manually using the "Reveal ACH details" button.

## What I need from you
- **Our deposit addresses per chain.** These must match exactly what Beekeeper has saved (TEXITcoin legacy "T…" address, plus Ethereum, Base, BNB and TRON addresses).
- **How to read TEXITcoin/Omni token transfers.** Either the TEXITcoin node access Beekeeper already uses, or I'll use the public TEXITcoin explorer if it shows TSD transfers.
- Ethereum, Base, BNB and TRON lookups use free public services. No key is needed to start.

## Technical details
- New table `cashout_transfers` (order id, chain, asset, from/to, txid unique, proof message and signature, verification checks, credited amount, status). It gets grants and an admin-only security policy.
- Signature checks use `viem` (`verifyMessage`) for EVM chains. For TXC I'll write a small compact-signature recovery with `@noble/secp256k1` using the `\x1aTEXITcoin Signed Message:\n` prefix and P2PKH version byte, so it runs on the server.
- Chain reads: EVM `eth_getTransactionReceipt` and decoding of the ERC-20 Transfer log; TRON through TronGrid; TXC through Omni RPC `omni_gettransaction` or the explorer.
- New secrets: `CASHOUT_DEPOSIT_ADDRESSES` (same JSON format as Beekeeper's), an optional `TXC_RPC_URL`/auth, and `BEEKEEPER_STATUS_URL` (defaults to Beekeeper's `/api/public/vectorpay-order-status`).
