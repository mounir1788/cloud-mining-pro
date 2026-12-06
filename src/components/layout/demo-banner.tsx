import { FlaskConical } from "lucide-react";
import { getI18n } from "@/i18n/server";

/**
 * Permanent, NON-configurable demo notice. Rendered by the root layout on every
 * page; intentionally not editable from the admin content manager.
 */
export async function DemoBanner() {
  const { t } = await getI18n();
  return (
    <div role="note" aria-label={t("demo.short")} data-testid="demo-banner" className="sticky top-0 z-50 bg-demo text-demo-fg">
      <p className="mx-auto flex max-w-7xl items-start justify-center gap-2 px-4 py-1.5 text-center text-[11px] font-semibold leading-snug sm:items-center sm:text-xs">
        <FlaskConical className="mt-0.5 size-3.5 shrink-0 sm:mt-0" aria-hidden />
        <span>{t("demo.banner")}</span>
      </p>
    </div>
  );
}
