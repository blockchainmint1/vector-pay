import { createFileRoute } from "@tanstack/react-router";
import { createWalletLinkHandler } from "@/lib/account/links.server";

export const Route = createFileRoute("/api/public/cryptopop_/link")({
  server: {
    handlers: {
      POST: createWalletLinkHandler(["CRYPTOPOP_WEBHOOK_SECRET", "CRYPTOPOP_WEBHOOK", "WEBHOOK_SECRET"]),
    },
  },
});
