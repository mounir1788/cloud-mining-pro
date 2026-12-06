import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy, ShieldAlert } from "lucide-react";
import { PageHero, Section } from "@/components/marketing/sections";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { getContent } from "@/server/services/cms";
import { getCurrentUser } from "@/server/auth/current";
import { ContactForm } from "./contact-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("contact.title") };
}

export default async function ContactPage() {
  const { t, locale } = await getI18n();
  const [content, user] = await Promise.all([getContent(db, locale), getCurrentUser()]);
  return (
    <>
      <PageHero title={t("contact.title")} subtitle={t("contact.subtitle")} />
      <Section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader><CardTitle>{t("contact.formTitle")}</CardTitle></CardHeader>
          <CardContent><ContactForm defaultName={user?.profile?.fullName} defaultEmail={user?.email} /></CardContent>
        </Card>
        <div className="space-y-5">
          <div className="rounded-2xl border border-demo/40 bg-demo/5 p-6">
            <h2 className="mb-2 flex items-center gap-2 font-semibold text-demo"><ShieldAlert className="size-5" aria-hidden />{t("contact.infoTitle")}</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-fg/85">{content["contact.info"] ?? t("contact.info")}</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6">
            <p className="flex items-start gap-2 text-sm text-muted"><LifeBuoy className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />{t("contact.supportHint")}</p>
            <Link href={user ? "/dashboard/support" : "/login"} className="mt-3 inline-block text-sm font-semibold text-accent-strong hover:underline">
              {user ? t("dash.nav.support") : t("nav.login")}
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
