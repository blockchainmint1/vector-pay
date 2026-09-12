import { createFileRoute } from "@tanstack/react-router";
import { createWalletHandoffHandler } from "@/lib/partner-api.server";

export const Route = createFileRoute("/api/public/beekeeper")({
  server: {
    handlers: {
      // Beekeeper uses its own dedicated secret; the shared wallet fallback is intentionally omitted.
      POST: createWalletHandoffHandler("beekeeper", "Beekeeper Wallet", [
        "BEEKEEPER_WEBHOOK_SECRET",
        "BEEKEEPER_WEBHOOK",
      ]),
    },
  },
});
