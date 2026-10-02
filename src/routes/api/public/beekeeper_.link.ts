import { createFileRoute } from "@tanstack/react-router";
import { createWalletLinkHandler } from "@/lib/account/links.server";

export const Route = createFileRoute("/api/public/beekeeper_/link")({
  server: {
    handlers: {
      POST: createWalletLinkHandler(["BEEKEEPER_WEBHOOK_SECRET", "BEEKEEPER_WEBHOOK"]),
    },
  },
});
