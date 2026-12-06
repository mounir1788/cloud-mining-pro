import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { getI18n } from "@/i18n/server";
import { TERMS } from "@/i18n/legal";
import { TERMS_LIVE } from "@/i18n/legal-live";
import { isLiveMode } from "@/lib/mode";

const doc = (l: keyof typeof TERMS) => (isLiveMode() ? TERMS_LIVE[l] : TERMS[l]);

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getI18n();
  return { title: doc(locale).title };
}

export default async function TermsPage() {
  const { locale, t } = await getI18n();
  return <LegalPage doc={doc(locale)} notice={t("demo.banner")} />;
}
