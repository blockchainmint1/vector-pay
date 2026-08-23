import { createFileRoute } from "@tanstack/react-router";
import { createWalletHandoffHandler } from "@/lib/partner-api.server";

export const Route = createFileRoute("/api/public/beekeeper")({
  server: {
    handlers: {
      POST: createWalletHandoffHandler("beekeeper", "Beekeeper Wallet", [
        "BEEKEEPER_WEBHOOK_SECRET",
        "BEEKEEPER_WEBHOOK",
        "WEBHOOK_SECRET",
      ]),
    },
  },
});
