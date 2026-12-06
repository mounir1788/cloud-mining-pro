import { PageHero, Section } from "@/components/marketing/sections";
import type { TERMS } from "@/i18n/legal";

type LegalDoc = (typeof TERMS)["en"];

export function LegalPage({ doc, notice }: { doc: LegalDoc; notice: string }) {
  return (
    <>
      <PageHero title={doc.title} subtitle={doc.updated} />
      <Section className="max-w-3xl">
        <p className="mb-6 rounded-xl border border-demo/40 bg-demo/5 p-4 text-sm font-semibold leading-relaxed text-demo">{notice}</p>
        <div className="prose-legal">
          <p>{doc.intro}</p>
          {doc.sections.map((s) => (
            <section key={s.h}>
              <h2>{s.h}</h2>
              {s.p?.map((p) => <p key={p}>{p}</p>)}
              {s.list && <ul>{s.list.map((li) => <li key={li}>{li}</li>)}</ul>}
            </section>
          ))}
        </div>
      </Section>
    </>
  );
}
