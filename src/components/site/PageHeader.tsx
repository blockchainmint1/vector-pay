import type { ReactNode } from "react";

export function PageHeader({
  badge,
  title,
  subtitle,
}: {
  badge?: ReactNode;
  title: string;
  subtitle?: string;
}) {
  return (
    <section className="bg-gradient-primary py-20 pt-32">
      <div className="container mx-auto px-4 text-center">
        {badge ? (
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/20 px-4 py-2 text-sm font-medium text-background">
            {badge}
          </div>
        ) : null}
        <h1 className="text-4xl font-bold text-background md:text-5xl">{title}</h1>
        {subtitle ? (
          <p className="mx-auto mt-4 max-w-3xl text-lg text-background/90">{subtitle}</p>
        ) : null}
      </div>
    </section>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-border bg-card p-6 shadow-soft ${className}`}>
      {children}
    </div>
  );
}

export function IconTile({ children }: { children: ReactNode }) {
  return (
    <div className="bg-gradient-primary flex h-12 w-12 items-center justify-center rounded-lg text-background">
      {children}
    </div>
  );
}

export function Section({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`py-16 md:py-20 ${className}`}>
      <div className="container mx-auto px-4">{children}</div>
    </section>
  );
}

export function LegalBody({ children }: { children: ReactNode }) {
  return (
    <Section>
      <div className="mx-auto max-w-3xl space-y-8">{children}</div>
    </Section>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-xl font-bold text-foreground">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}
