import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { getI18n } from "@/i18n/server";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = await getI18n();
  return (
    <div className="relative flex flex-1 flex-col">
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" aria-hidden />
      <header className="relative z-10 mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <LanguageSwitcher />
      </header>
      <main id="main" className="relative z-10 flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:py-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
      <footer className="relative z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4 py-6 text-xs text-subtle">
        <Link href="/" className="hover:text-fg">{t("nav.home")}</Link>
        <Link href="/how-it-works" className="hover:text-fg">{t("nav.howItWorks")}</Link>
        <Link href="/terms" className="hover:text-fg">{t("nav.terms")}</Link>
        <Link href="/privacy" className="hover:text-fg">{t("nav.privacy")}</Link>
      </footer>
    </div>
  );
}
