import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "@/components/auth/forms";
import { Alert } from "@/components/ui/alert";
import { getI18n } from "@/i18n/server";
import { smtpConfigured } from "@/lib/env";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("auth.forgotTitle") };
}

export default async function ForgotPasswordPage() {
  const { t } = await getI18n();
  return (
    <AuthCard
      title={t("auth.forgotTitle")}
      subtitle={t("auth.forgotSubtitle")}
      footer={<Link href="/login" className="font-semibold text-accent-strong hover:underline">{t("auth.goToLogin")}</Link>}
    >
      <div className="grid gap-4">
        {!smtpConfigured() && <Alert tone="info">{t("auth.mailNotConfigured")}</Alert>}
        <ForgotPasswordForm />
      </div>
    </AuthCard>
  );
}
