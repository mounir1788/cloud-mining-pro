import type { Metadata } from "next";
import { Eye, GraduationCap, ShieldCheck, Ban } from "lucide-react";
import { PageHero, Section, FeatureCard } from "@/components/marketing/sections";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { getContent } from "@/server/services/cms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("about.title") };
}

export default async function AboutPage() {
  const { t, locale } = await getI18n();
  const content = await getContent(db, locale);
  return (
    <>
      <PageHero title={t("about.title")} subtitle={t("about.subtitle")} />
      <Section className="grid gap-6 md:grid-cols-2">
        <article className="rounded-2xl border border-border bg-surface p-7">
          <h2 className="mb-3 text-xl font-semibold text-fg">{t("about.storyTitle")}</h2>
          <p className="whitespace-pre-line leading-relaxed text-muted">{content["about.story"] ?? t("about.story")}</p>
        </article>
        <article className="rounded-2xl border border-border bg-surface p-7">
          <h2 className="mb-3 text-xl font-semibold text-fg">{t("about.missionTitle")}</h2>
          <p className="whitespace-pre-line leading-relaxed text-muted">{content["about.mission"] ?? t("about.mission")}</p>
        </article>
      </Section>
      <Section className="pt-0">
        <h2 className="mb-8 text-center text-2xl font-bold text-fg">{t("about.valuesTitle")}</h2>
        <div className="grid gap-6 md:grid-cols-3">
          <FeatureCard icon={<Eye className="size-5" />} title={t("about.value1Title")} text={t("about.value1Text")} />
          <FeatureCard icon={<ShieldCheck className="size-5" />} title={t("about.value2Title")} text={t("about.value2Text")} />
          <FeatureCard icon={<GraduationCap className="size-5" />} title={t("about.value3Title")} text={t("about.value3Text")} />
        </div>
        <div className="mt-10 flex gap-4 rounded-2xl border border-demo/40 bg-demo/5 p-6">
          <Ban className="mt-1 size-6 shrink-0 text-demo" aria-hidden />
          <div>
            <h2 className="font-semibold text-demo">{t("about.notTitle")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-fg/85">{t("about.notText")}</p>
          </div>
        </div>
      </Section>
    </>
  );
}
