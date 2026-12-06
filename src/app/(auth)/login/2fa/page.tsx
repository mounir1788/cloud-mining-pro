import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { TwoFactorForm } from "@/components/auth/forms";
import { getI18n } from "@/i18n/server";
import { getSession } from "@/server/auth/current";
import { logoutAction } from "@/server/actions/auth";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("auth.twoFactorTitle") };
}

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { t } = await getI18n();
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.twoFactorPending) redirect("/dashboard");
  const { next } = await searchParams;
  return (
    <AuthCard
      title={t("auth.twoFactorTitle")}
      subtitle={t("auth.twoFactorSubtitle")}
      footer={<form action={logoutAction}><button type="submit" className="font-semibold text-accent-strong hover:underline">{t("common.cancel")}</button></form>}
    >
      <TwoFactorForm next={typeof next === "string" ? next : undefined} />
    </AuthCard>
  );
}
