import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHero({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-border/60">
      <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" aria-hidden />
      <div className="relative mx-auto max-w-4xl px-4 py-16 text-center sm:px-6 sm:py-20">
        <h1 className="animate-fade-up text-3xl font-bold tracking-tight text-fg sm:text-5xl">{title}</h1>
        {subtitle && <p className="animate-fade-up mx-auto mt-4 max-w-2xl text-base text-muted sm:text-lg [animation-delay:80ms]">{subtitle}</p>}
        {children}
      </div>
    </section>
  );
}

export function Section({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20", className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ title, subtitle, align = "center" }: { title: string; subtitle?: string; align?: "center" | "start" }) {
  return (
    <div className={cn("mb-10", align === "center" && "text-center")}>
      <h2 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">{title}</h2>
      {subtitle && <p className={cn("mt-3 text-muted", align === "center" && "mx-auto max-w-2xl")}>{subtitle}</p>}
    </div>
  );
}

export function FeatureCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="group rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-accent/40">
      <div className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">{icon}</div>
      <h3 className="mb-2 font-semibold text-fg">{title}</h3>
      <p className="text-sm leading-relaxed text-muted">{text}</p>
    </div>
  );
}
