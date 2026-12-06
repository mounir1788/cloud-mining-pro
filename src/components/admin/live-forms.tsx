"use client";

import { useState } from "react";
import { PlugZap, Save } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField } from "@/components/forms/fields";
import { useI18n } from "@/i18n/client";
import type { ActionResult } from "@/server/actions/result";
import type { AntpoolProbe } from "@/server/integrations/antpool";

type Action<T> = (prev: ActionResult<T>, form: FormData) => Promise<ActionResult<T>>;

/** Records one closed UTC day of actual pool earnings, then distributes it. */
export function RecordEarningsForm({ action, defaultDay }: { action: Action<{ created: number; amount: string }>; defaultDay: string }) {
  const { t, num } = useI18n();
  return (
    <ActionForm
      action={action}
      resetOnSuccess
      toastOnSuccess={false}
      onResult={(r) => r.ok && r.data && toast.success(t("admin.earnings.recorded", { created: r.data.created, amount: num(r.data.amount, 4) }))}
      confirmMessage={t("admin.earnings.confirm")}
      className="grid gap-4 sm:grid-cols-2"
    >
      <TextField name="day" type="date" label={t("admin.earnings.day")} defaultValue={defaultDay} max={defaultDay} required />
      <TextField name="btcAmount" label={t("admin.earnings.btc")} required inputMode="decimal" placeholder="0.00123456" pattern="^\d{1,12}(\.\d{1,8})?$" className="[&_input]:font-mono" />
      <TextField name="btcUsdtRate" label={t("admin.earnings.rate")} required inputMode="decimal" placeholder="95000.00" pattern="^\d{1,12}(\.\d{1,8})?$" className="[&_input]:font-mono" />
      <TextField name="poolHashrateTh" label={t("admin.earnings.poolHashrate")} required inputMode="decimal" placeholder="1500" pattern="^\d{1,10}(\.\d{1,4})?$" className="[&_input]:font-mono" />
      <TextField name="note" label={`${t("common.note")} (${t("common.optional")})`} maxLength={300} placeholder={t("admin.earnings.notePlaceholder")} className="sm:col-span-2" />
      <p className="text-xs text-subtle sm:col-span-2">{t("admin.earnings.formHint")}</p>
      <div className="sm:col-span-2"><SubmitButton data-testid="record-earnings"><Save />{t("admin.earnings.submit")}</SubmitButton></div>
    </ActionForm>
  );
}

/** Calls Antpool with the configured read-only key and shows the raw answer (nothing is stored). */
export function AntpoolTest({ action }: { action: Action<AntpoolProbe[]> }) {
  const { t } = useI18n();
  const [results, setResults] = useState<AntpoolProbe[] | null>(null);
  return (
    <div className="grid gap-3">
      <ActionForm action={action} toastOnSuccess={false} onResult={(r) => r.ok && r.data && setResults(r.data)}>
        <SubmitButton variant="secondary" data-testid="antpool-test"><PlugZap />{t("admin.earnings.antpoolTest")}</SubmitButton>
      </ActionForm>
      {results?.map((r) => (
        <div key={r.endpoint} className="rounded-lg border border-border bg-surface-2 p-3 text-xs">
          <p className={r.ok ? "font-semibold text-accent-strong" : "font-semibold text-danger"}>{r.endpoint}.htm — {r.ok ? "OK" : t("admin.earnings.antpoolFail")} {r.httpStatus ? `(HTTP ${r.httpStatus})` : ""}</p>
          {r.error && <p className="mt-1 text-danger">{r.error}</p>}
          <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap text-[11px] text-muted wrap-anywhere">{JSON.stringify(r.body, null, 2)}</pre>
        </div>
      ))}
    </div>
  );
}
