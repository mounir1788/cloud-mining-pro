"use client";

import { useEffect } from "react";
import { AlertOctagon, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-24">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 inline-flex size-14 items-center justify-center rounded-2xl bg-danger-soft text-danger"><AlertOctagon className="size-7" aria-hidden /></div>
        <h1 className="text-2xl font-bold text-fg">{t("errors.errorTitle")}</h1>
        <p className="mt-3 text-muted">{t("errors.generic")}</p>
        {error.digest && <p className="num mt-2 text-xs text-subtle">ref: {error.digest}</p>}
        <Button className="mt-8" onClick={reset}><RotateCcw />{t("common.back")}</Button>
      </div>
    </main>
  );
}
