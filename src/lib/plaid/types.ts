// Client-safe shapes shared by the checkout server functions and the UI.

export interface BankSummary {
  institution: string | null;
  accountName: string;
  mask: string;
  subtype: string;
  routingLast4: string;
  availableBalance: number | null;
  currency: string;
  holderNames: string[];
  /** Opaque, server-sealed record: Plaid access token + full ACH numbers. Never readable on device. */
  sealedRef: string;
  linkedAt: number;
}

export type GateStatus = "pass" | "warn" | "fail";

export interface GateCheck {
  id: string;
  label: string;
  status: GateStatus;
  detail: string;
}

export type RiskDecision = "allow" | "review" | "decline" | "unavailable";

export interface CheckoutOrder {
  id: string;
  reference: string;
  direction: "topup" | "cashout";
  status: string;
  asset: string | null;
  chain: string | null;
  assetAmount: number | null;
  usdAmount: number;
  feeUsd: number;
  totalUsd: number;
  accountRef: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  /** Wallet-supplied page to send the customer back to once checkout finishes. */
  returnUrl: string | null;


  destinationAddress: string | null;
  depositAddress: string | null;
  bank: {
    institution: string | null;
    mask: string;
    subtype: string;
    routingLast4: string;
    holderNames: string[];
  } | null;
  gateChecks: GateCheck[];
  onchainTxid: string | null;
  /** Payout bank remembered from this customer's earlier cash-out (masked only). */
  savedBank: { institution: string | null; mask: string; subtype: string | null } | null;
  /** Customer identity collected on checkout (wallet orders carry only a private ID). */
  identity: { required: boolean; verified: boolean; known: boolean; emailHint: string | null };
  createdAt: string;
}

export interface AuthorizeResult {
  order: CheckoutOrder;
  checks: GateCheck[];
  riskDecision: RiskDecision;
}
