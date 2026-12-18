import { createFileRoute } from "@tanstack/react-router";
import { createWalletSetupHandler } from "@/lib/embed/setup.server";

// BeeKeeper's server starts a bank setup session for one wallet customer ID.
// Signed like /api/public/beekeeper/link; the partner is fixed by the secret.
export const Route = createFileRoute("/api/public/beekeeper_/setup")({
  server: {
    handlers: {
      POST: createWalletSetupHandler(["BEEKEEPER_WEBHOOK_SECRET", "BEEKEEPER_WEBHOOK"]),
    },
  },
});
