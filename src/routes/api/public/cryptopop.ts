import { createFileRoute } from "@tanstack/react-router";
import { createWalletHandoffHandler } from "@/lib/partner-api.server";

export const Route = createFileRoute("/api/public/cryptopop")({
  server: {
    handlers: {
      POST: createWalletHandoffHandler("cryptopop", "CryptoPop Wallet", [
        "CRYPTOPOP_WEBHOOK_SECRET",
        "CRYPTOPOP_WEBHOOK",
        "WEBHOOK_SECRET",
      ]),
    },
  },
});
