import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { Logo } from "./logo";

export async function SiteFooter() {
  const { t, live } = await getI18n();
  const year = new Date().getUTCFullYear();
  const col = (title: string, links: { href: string; label: string }[]) => (
    <div>
      <h3 className="mb-3 text-sm font-semibold text-fg">{title}</h3>
      <ul className="space-y-2">
        {links.map((l) => (
          <li key={l.href}><Link href={l.href} className="text-sm text-muted hover:text-fg">{l.label}</Link></li>
        ))}
      </ul>
    </div>
  );
  return (
    <footer className="mt-auto border-t border-border bg-surface/40">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-sm text-sm text-muted">{t("footer.tagline")}</p>
          <p className="max-w-md rounded-xl border border-demo/30 bg-demo/5 p-3 text-xs leading-relaxed text-demo">{t("footer.disclaimer")}</p>
        </div>
        {col(t("footer.platform"), [
          { href: "/about", label: t("nav.about") },
          { href: "/how-it-works", label: t("nav.howItWorks") },
          { href: "/plans", label: t("nav.plans") },
          { href: "/faq", label: t("nav.faq") },
          { href: "/contact", label: t("nav.contact") },
        ])}
        {col(t("footer.legal"), [
          { href: "/terms", label: t("nav.terms") },
          { href: "/privacy", label: t("nav.privacy") },
        ])}
      </div>
      <div className="border-t border-border/60">
        <p className="mx-auto max-w-7xl px-4 py-5 text-xs text-subtle sm:px-6">© {year} Cloud Mining Pro{live ? "" : ` — ${t("demo.short")}`}. {t("footer.rights")}</p>
      </div>
    </footer>
  );
}
