import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/forms";
import { Alert } from "@/components/ui/alert";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("auth.resetTitle") };
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { t } = await getI18n();
  const { token } = await searchParams;
  return (
    <AuthCard title={t("auth.resetTitle")} footer={<Link href="/login" className="font-semibold text-accent-strong hover:underline">{t("auth.goToLogin")}</Link>}>
      {typeof token === "string" && token.length >= 20 && token.length <= 100 ? (
        <ResetPasswordForm token={token} />
      ) : (
        <Alert tone="danger">{t("errors.INVALID_TOKEN")}</Alert>
      )}
    </AuthCard>
  );
}
