import type { Metadata } from "next";
import Link from "next/link";
import { Calculator, CircleSlash, PauseCircle } from "lucide-react";
import { PageHero, Section } from "@/components/marketing/sections";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("how.title") };
}

export default async function HowItWorksPage() {
  const { t } = await getI18n();
  const steps = [1, 2, 3, 4, 5].map((n) => ({ title: t(`how.s${n}Title`), text: t(`how.s${n}Text`) }));
  return (
    <>
      <PageHero title={t("how.title")} subtitle={t("how.subtitle")} />
      <Section className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <ol className="relative space-y-6 border-s border-border ps-6">
          {steps.map((s) => (
            <li key={s.title} className="relative">
              <span className="absolute -start-[31px] top-1.5 size-3 rounded-full border-2 border-bg bg-accent" aria-hidden />
              <h2 className="text-lg font-semibold text-fg">{s.title}</h2>
              <p className="mt-1.5 leading-relaxed text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
        <aside className="space-y-5">
          <div className="rounded-2xl border border-accent/30 bg-surface p-6">
            <h2 className="mb-3 flex items-center gap-2 font-semibold text-fg"><Calculator className="size-5 text-accent" aria-hidden />{t("how.formulaTitle")}</h2>
            <p className="rounded-lg bg-surface-2 p-3 font-mono text-sm leading-relaxed text-accent-strong">{t("how.formula")}</p>
            <h3 className="mb-1 mt-5 text-sm font-semibold text-fg">{t("how.exampleTitle")}</h3>
            <p className="text-sm leading-relaxed text-muted">{t("how.example")}</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6">
            <h2 className="mb-2 flex items-center gap-2 font-semibold text-fg"><PauseCircle className="size-5 text-warning" aria-hidden />{t("how.pauseTitle")}</h2>
            <p className="text-sm leading-relaxed text-muted">{t("how.pauseText")}</p>
          </div>
          <div className="rounded-2xl border border-demo/40 bg-demo/5 p-6">
            <h2 className="mb-3 flex items-center gap-2 font-semibold text-demo"><CircleSlash className="size-5" aria-hidden />{t("how.notRealTitle")}</h2>
            <ul className="list-disc space-y-1.5 ps-5 text-sm text-fg/85">
              <li>{t("how.notReal1")}</li>
              <li>{t("how.notReal2")}</li>
              <li>{t("how.notReal3")}</li>
            </ul>
          </div>
          <Button asChild className="w-full" size="lg"><Link href="/register">{t("home.ctaPrimary")}</Link></Button>
        </aside>
      </Section>
    </>
  );
}
