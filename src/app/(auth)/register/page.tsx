import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { RegisterForm } from "@/components/auth/forms";
import { Alert } from "@/components/ui/alert";
import { getI18n } from "@/i18n/server";
import { formatNumber } from "@/i18n/format";
import { db } from "@/lib/db";
import { smtpConfigured } from "@/lib/env";
import { getCurrentUser } from "@/server/auth/current";
import { getSettings } from "@/server/services/settings";
import { getWelcomeOffer } from "@/server/views/plans";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.register") };
}

export default async function RegisterPage() {
  const { t, locale } = await getI18n();
  if (await getCurrentUser()) redirect("/dashboard");
  const [settings, offer] = await Promise.all([getSettings(db), getWelcomeOffer()]);
  return (
    <AuthCard
      title={t("auth.registerTitle")}
      subtitle={t("auth.registerSubtitle")}
      footer={<>{t("auth.haveAccount")} <Link href="/login" className="font-semibold text-accent-strong hover:underline">{t("nav.login")}</Link></>}
    >
      {!settings["auth.registrationOpen"] ? (
        <Alert tone="warning">{t("errors.REGISTRATION_CLOSED")}</Alert>
      ) : (
        <div className="grid gap-4">
          {offer && (
            <Alert tone="success">
              {t("auth.welcomeOffer", { hashrate: formatNumber(offer.hashrate, locale, { min: 0, max: 4 }), days: offer.days })}
            </Alert>
          )}
          {!smtpConfigured() && <Alert tone="info">{t("auth.mailNotConfigured")}</Alert>}
          <RegisterForm />
        </div>
      )}
    </AuthCard>
  );
}
