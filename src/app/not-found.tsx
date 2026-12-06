import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-24">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 inline-flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong"><Compass className="size-7" aria-hidden /></div>
        <p className="num text-sm font-semibold text-accent-strong">404</p>
        <h1 className="mt-2 text-3xl font-bold text-fg">{t("errors.notFoundTitle")}</h1>
        <p className="mt-3 text-muted">{t("errors.notFoundText")}</p>
        <Button asChild className="mt-8"><Link href="/">{t("nav.home")}</Link></Button>
      </div>
    </main>
  );
}
