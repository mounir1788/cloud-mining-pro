import Link from "next/link";
import { ArrowRight, BookOpenCheck, Cpu, Gift, Languages, ShieldCheck, UserPlus, Wallet, Server, LineChart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Section, SectionTitle, FeatureCard } from "@/components/marketing/sections";
import { PlanCard } from "@/components/marketing/plan-card";
import { LiveSimPreview } from "@/components/marketing/live-sim-preview";
import { FarmStatusCard, type FarmStatus } from "@/components/marketing/farm-status-card";
import { capacityStatus } from "@/server/services/pool-earnings";
import { isoDate } from "@/lib/dates";
import { getI18n } from "@/i18n/server";
import { formatNumber } from "@/i18n/format";
import { db } from "@/lib/db";
import { getContent, listPublishedFaqs } from "@/server/services/cms";
import { getPublicDemoStats } from "@/server/services/stats";
import { getSetting } from "@/server/services/settings";
import { getPlanViews, getWelcomeOffer } from "@/server/views/plans";

export default async function HomePage() {
  const { t, locale, live } = await getI18n();
  const [content, stats, { plans }, faqs, paused, welcomeOffer] = await Promise.all([
    getContent(db, locale),
    getPublicDemoStats(db),
    getPlanViews(locale),
    listPublishedFaqs(db, locale),
    getSetting(db, "simulation.paused"),
    getWelcomeOffer(),
  ]);
  const showcase = plans.find((p) => p.isFeatured) ?? plans[0];
  let farm: FarmStatus | null = null;
  if (live) {
    const [cap, last] = await Promise.all([capacityStatus(db), db.poolEarning.findFirst({ orderBy: { day: "desc" } })]);
    farm = { capacityTh: cap.capacityTh, availableTh: cap.availableTh, lastDay: last ? isoDate(last.day) : null, lastPerTh: last ? last.perThUsdt.toString() : null };
  }

  const steps = [
    { icon: <UserPlus className="size-5" />, title: t("home.step1Title"), text: t("home.step1Text") },
    { icon: <Wallet className="size-5" />, title: t("home.step2Title"), text: t("home.step2Text") },
    { icon: <Cpu className="size-5" />, title: t("home.step3Title"), text: t("home.step3Text") },
    { icon: <LineChart className="size-5" />, title: t("home.step4Title"), text: t("home.step4Text") },
  ];
  const features = [
    { icon: <BookOpenCheck className="size-5" />, title: t("home.feature1Title"), text: t("home.feature1Text") },
    { icon: <Server className="size-5" />, title: t("home.feature2Title"), text: t("home.feature2Text") },
    { icon: <ShieldCheck className="size-5" />, title: t("home.feature3Title"), text: t("home.feature3Text") },
    { icon: <Languages className="size-5" />, title: t("home.feature4Title"), text: t("home.feature4Text") },
  ];
  const statItems = [
    { label: t("home.statUsers"), value: formatNumber(stats.users, locale, { min: 0 }) },
    { label: t("home.statContracts"), value: formatNumber(stats.activeContracts, locale, { min: 0 }) },
    { label: t("home.statHashrate"), value: formatNumber(stats.hashrateTh, locale, { min: 0 }) },
    { label: t("home.statRewards"), value: formatNumber(stats.rewards, locale) },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/60">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_25%,transparent_75%)]" aria-hidden />
        <div className="absolute -top-40 start-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl rtl:translate-x-1/2" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.15fr_1fr]">
          <div className="animate-fade-up">
            <Badge tone={live ? "success" : "demo"} className="mb-5">{t("home.badge")}</Badge>
            <h1 className="text-4xl font-bold leading-tight tracking-tight text-fg sm:text-5xl lg:text-6xl">
              {content["home.heroTitle"] ?? t("home.heroTitle")}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              {content["home.heroSubtitle"] ?? t("home.heroSubtitle")}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/register">{t("home.ctaPrimary")}<ArrowRight className="rtl:rotate-180" /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/how-it-works">{t("home.ctaSecondary")}</Link></Button>
            </div>
          </div>
          {farm ? (
            <div className="animate-fade-up [animation-delay:120ms]"><FarmStatusCard farm={farm} t={t} locale={locale} /></div>
          ) : showcase && (
            <div className="animate-fade-up [animation-delay:120ms]">
              <LiveSimPreview planName={showcase.name} hashrateTh={showcase.hashrateTh} dailyReward={showcase.estDaily} paused={paused} />
            </div>
          )}
        </div>
      </section>

      {/* Demo stats */}
      <Section className="py-12 sm:py-14">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-fg">{t("home.statsTitle")}</h2>
          <Badge tone={live ? "neutral" : "demo"}>{t("demo.statsNotice")}</Badge>
        </div>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {statItems.map((s) => (
            <div key={s.label} className="rounded-2xl border border-border bg-surface p-5">
              <dt className="text-xs text-muted">{s.label}</dt>
              <dd className="num mt-2 text-2xl font-bold text-fg sm:text-3xl">{s.value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {/* Plans */}
      <Section className="pt-4">
        <SectionTitle title={t("home.plansTitle")} subtitle={t("home.plansSubtitle")} />
        <div className="flex flex-wrap justify-center gap-6 *:w-full md:*:w-[calc((100%-1.5rem)/2)] lg:*:w-[calc((100%-3rem)/3)]">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} t={t} locale={locale} action={<Button asChild className="w-full" variant={p.isFeatured ? "default" : "secondary"}><Link href="/register">{t("home.ctaPrimary")}</Link></Button>} />
          ))}
        </div>
      </Section>

      {/* How it works */}
      <section className="border-y border-border/60 bg-surface/30">
        <Section>
          <SectionTitle title={t("home.howTitle")} subtitle={t("home.howSubtitle")} />
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-border bg-surface p-6">
                <span className="num absolute end-5 top-5 text-3xl font-bold text-surface-3">{String(i + 1).padStart(2, "0")}</span>
                <div className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">{s.icon}</div>
                <h3 className="mb-2 font-semibold text-fg">{s.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 text-center">
            <Button asChild variant="link"><Link href="/how-it-works">{t("common.learnMore")}<ArrowRight className="rtl:rotate-180" /></Link></Button>
          </div>
        </Section>
      </section>

      {/* Features */}
      <Section>
        <SectionTitle title={t("home.featuresTitle")} />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => <FeatureCard key={f.title} {...f} />)}
        </div>
      </Section>

      {/* FAQ preview */}
      {faqs.length > 0 && (
        <Section className="pt-0">
          <SectionTitle title={t("home.faqTitle")} />
          <div className="mx-auto max-w-3xl space-y-3">
            {faqs.slice(0, 4).map((f) => (
              <details key={f.id} className="group rounded-xl border border-border bg-surface px-5 py-4 open:border-accent/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-fg">
                  {f.question}
                  <span className="text-accent transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{f.answer}</p>
              </details>
            ))}
          </div>
          <div className="mt-6 text-center">
            <Button asChild variant="link"><Link href="/faq">{t("common.viewAll")}<ArrowRight className="rtl:rotate-180" /></Link></Button>
          </div>
        </Section>
      )}

      {/* CTA */}
      <Section className="pt-0">
        <div className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-surface-2 to-surface p-8 text-center sm:p-14">
          <div className="bg-grid absolute inset-0 opacity-40" aria-hidden />
          <div className="relative">
            <h2 className="text-2xl font-bold text-fg sm:text-3xl">{t("home.ctaTitle")}</h2>
            <p className="mx-auto mt-3 max-w-xl text-muted">{t("home.ctaText")}</p>
            {welcomeOffer && (
              <p className="mt-5 inline-flex max-w-xl items-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-1.5 text-sm font-medium text-accent-strong" data-testid="welcome-offer">
                <Gift className="size-4 shrink-0" aria-hidden />
                {t("auth.welcomeOffer", { hashrate: formatNumber(welcomeOffer.hashrate, locale, { min: 0, max: 4 }), days: welcomeOffer.days })}
              </p>
            )}
            <div><Button asChild size="lg" className="mt-7"><Link href="/register">{t("nav.register")}</Link></Button></div>
          </div>
        </div>
      </Section>
    </>
  );
}
