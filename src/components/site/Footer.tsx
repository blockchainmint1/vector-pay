import { Link } from "@tanstack/react-router";

const legalLinks = [
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/privacy-policy", label: "Comprehensive Privacy Policy" },
  { to: "/terms", label: "Terms of Use" },
  { to: "/cookies", label: "Cookies Policy" },
  { to: "/cookie-settings", label: "Cookie Settings" },
  { to: "/sanctions", label: "Sanctions Compliance" },
  { to: "/legal-disclaimer", label: "Legal Disclaimer" },
  { to: "/legal-notice", label: "Legal Notice" },
  { to: "/login", label: "Portal Access" },
] as const;

export function Footer() {
  return (
    <footer className="bg-primary py-12 text-primary-foreground">
      <div className="container mx-auto px-4">
        <div className="grid gap-10 md:grid-cols-3">
          <div className="md:col-span-2">
            <span className="text-2xl font-bold tracking-tight">VectorPay LLC</span>
            <p className="mt-4 max-w-xl text-sm text-primary-foreground/80">
              FinCEN Registered Money Services Business providing countertop terminals,
              card-present processing, and verified bank payment acceptance for United States
              merchants.
            </p>
            <p className="mt-4 text-sm text-primary-foreground/70">
              1001 S Main St # 11903, Kalispell, MT 59901-1498
            </p>
            <p className="mt-1 text-sm text-primary-foreground/70">
              MSB Reg. No. 31000314930359 · Montana file no. C1581254
            </p>
            <p className="mt-4 text-sm text-primary-foreground/70">
              support@vector-pay.com · compliance@vector-pay.com
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold tracking-wide uppercase">Legal</h3>
            <ul className="mt-4 space-y-2">
              {legalLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-sm text-primary-foreground/80 transition-colors hover:text-primary-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 space-y-2 border-t border-primary-foreground/20 pt-6 text-xs leading-relaxed text-primary-foreground/70">
          <p>
            VectorPay LLC | FinCEN Registered Money Services Business (MSB) | MSB Registration No.
            31000314930359
          </p>
          <p>
            Registration with FinCEN does not constitute certification, endorsement, or approval of
            VectorPay LLC by FinCEN or the U.S. Department of the Treasury.
          </p>
        </div>
      </div>
    </footer>
  );
}
