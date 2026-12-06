import type { Metadata } from "next";
import { PageHero, Section } from "@/components/marketing/sections";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { listPublishedFaqs } from "@/server/services/cms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("faq.title") };
}

export default async function FaqPage() {
  const { t, locale } = await getI18n();
  const faqs = await listPublishedFaqs(db, locale);
  return (
    <>
      <PageHero title={t("faq.title")} subtitle={t("faq.subtitle")} />
      <Section>
        <div className="mx-auto max-w-3xl space-y-3" data-testid="faq-list">
          {faqs.length === 0 && <p className="text-center text-muted">{t("common.noData")}</p>}
          {faqs.map((f, i) => (
            <details key={f.id} open={i === 0} className="group rounded-xl border border-border bg-surface px-5 py-4 open:border-accent/40">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-fg">
                {f.question}
                <span className="text-lg text-accent transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted">{f.answer}</p>
            </details>
          ))}
        </div>
      </Section>
    </>
  );
}
