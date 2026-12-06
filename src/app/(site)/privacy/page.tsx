import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { getI18n } from "@/i18n/server";
import { PRIVACY } from "@/i18n/legal";
import { livePrivacy } from "@/i18n/legal-live";
import { isLiveMode } from "@/lib/mode";

const doc = (l: keyof typeof PRIVACY) => (isLiveMode() ? livePrivacy(PRIVACY[l], l) : PRIVACY[l]);

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getI18n();
  return { title: doc(locale).title };
}

export default async function PrivacyPage() {
  const { locale, t } = await getI18n();
  return <LegalPage doc={doc(locale)} notice={t("demo.banner")} />;
}
