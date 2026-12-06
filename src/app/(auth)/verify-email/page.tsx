import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { isAppError } from "@/lib/errors";
import { verifyEmail } from "@/server/services/auth";
import { getCurrentUser } from "@/server/auth/current";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("auth.verifyTitle") };
}

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { t } = await getI18n();
  const { token } = await searchParams;
  let ok = false;
  try {
    if (typeof token === "string") {
      await verifyEmail(db, token);
      ok = true;
    }
  } catch (e) {
    if (!isAppError(e)) throw e;
  }
  const user = await getCurrentUser();
  return (
    <AuthCard title={t("auth.verifyTitle")}>
      <div className="grid gap-5">
        {ok ? <Alert tone="success">{t("auth.verifySuccess")}</Alert> : <Alert tone="danger">{t("auth.verifyFailed")}</Alert>}
        <Button asChild size="lg">
          <Link href={user ? "/dashboard" : "/login"}>{user ? t("auth.goToDashboard") : t("auth.goToLogin")}</Link>
        </Button>
      </div>
    </AuthCard>
  );
}
