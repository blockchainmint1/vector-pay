import { Link } from "@tanstack/react-router";
import { Cookie } from "lucide-react";
import type { ReactNode } from "react";

import { Footer } from "./Footer";
import { Header } from "./Header";

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <Link
        to="/cookie-settings"
        aria-label="Cookie Settings"
        className="fixed bottom-4 left-4 z-40 rounded-full bg-primary p-3 text-primary-foreground shadow-strong transition-colors hover:bg-accent"
      >
        <Cookie className="h-5 w-5" />
      </Link>
      <Header />
      <main>{children}</main>
      <Footer />
    </div>
  );
}
