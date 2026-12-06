import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/server/auth/current";
import { Logo } from "./logo";
import { LanguageSwitcher } from "./language-switcher";
import { MobileMenu } from "./mobile-menu";
import { NavLink } from "./nav-link";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "/", key: "nav.home", exact: true },
  { href: "/about", key: "nav.about" },
  { href: "/how-it-works", key: "nav.howItWorks" },
  { href: "/plans", key: "nav.plans" },
  { href: "/faq", key: "nav.faq" },
  { href: "/contact", key: "nav.contact" },
];

export async function SiteHeader() {
  const { t } = await getI18n();
  const user = await getCurrentUser();
  return (
    <header className="relative z-40 border-b border-border/60 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {LINKS.map((l) => (
            <NavLink key={l.href} href={l.href} exact={l.exact} className="rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:text-fg" activeClassName="text-fg bg-surface-2">
              {t(l.key)}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <LanguageSwitcher />
          <div className="hidden items-center gap-2 sm:flex">
            {user ? (
              <Button asChild size="sm"><Link href="/dashboard"><LayoutDashboard />{t("nav.dashboard")}</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm"><Link href="/login">{t("nav.login")}</Link></Button>
                <Button asChild size="sm"><Link href="/register">{t("nav.register")}</Link></Button>
              </>
            )}
          </div>
          <div className="lg:hidden">
            <MobileMenu title={t("nav.menu")}>
              {LINKS.map((l) => (
                <NavLink key={l.href} href={l.href} exact={l.exact} className="rounded-lg px-3 py-3 text-base text-muted hover:bg-surface-2 hover:text-fg" activeClassName="bg-surface-2 text-fg">
                  {t(l.key)}
                </NavLink>
              ))}
              <div className="mt-4 grid gap-2 border-t border-border pt-4">
                {user ? (
                  <Button asChild><Link href="/dashboard">{t("nav.dashboard")}</Link></Button>
                ) : (
                  <>
                    <Button asChild variant="secondary"><Link href="/login">{t("nav.login")}</Link></Button>
                    <Button asChild><Link href="/register">{t("nav.register")}</Link></Button>
                  </>
                )}
              </div>
            </MobileMenu>
          </div>
        </div>
      </div>
    </header>
  );
}
