import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { getI18n } from "@/i18n/server";
import { I18nProvider } from "@/i18n/client";
import { DemoBanner } from "@/components/layout/demo-banner";
import { AppToaster } from "@/components/layout/toaster";

export async function generateMetadata(): Promise<Metadata> {
  const { t, live } = await getI18n();
  return {
    title: { default: t("meta.title"), template: live ? "%s · Cloud Mining Pro" : `%s · Cloud Mining Pro (${t("demo.short")})` },
    description: t("meta.description"),
    applicationName: live ? "Cloud Mining Pro" : "Cloud Mining Pro (Demo)",
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: "#070b14", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, dir, dict, live } = await getI18n();
  return (
    <html lang={locale} dir={dir} className="h-full">
      <body className="flex min-h-full flex-col">
        <I18nProvider locale={locale} dict={dict} live={live}>
          {/* The permanent DEMO notice exists only while the platform runs as a simulation. */}
          {!live && <DemoBanner />}
          {children}
          <AppToaster dir={dir} />
        </I18nProvider>
      </body>
    </html>
  );
}
