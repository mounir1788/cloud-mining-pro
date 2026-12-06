"use client";

import { useState, type ReactNode } from "react";
import { Play, Save } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField, TextAreaField, SelectField } from "@/components/forms/fields";
import { Checkbox, Input } from "@/components/ui/form-controls";
import type { buttonVariants } from "@/components/ui/button";
import type { VariantProps } from "class-variance-authority";
import { useI18n } from "@/i18n/client";
import type { ActionResult } from "@/server/actions/result";
import { cn } from "@/lib/utils";

type Action<T = undefined> = (prev: ActionResult<T>, form: FormData) => Promise<ActionResult<T>>;

/** One-click admin operation with hidden fields, optional note and confirmation. */
export function ActionButton({
  action, fields, label, icon, variant = "secondary", confirm = false, note = false, reference = false, testId,
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  icon?: ReactNode;
  variant?: VariantProps<typeof buttonVariants>["variant"];
  confirm?: boolean;
  note?: boolean;
  /** live mode: required transfer reference (tx hash / exchange withdrawal id) */
  reference?: boolean;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <ActionForm action={action} confirmMessage={confirm ? t("admin.confirmAction") : undefined} className="flex items-center gap-1.5">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {reference && <Input name="reference" required minLength={4} maxLength={200} pattern="[A-Za-z0-9][A-Za-z0-9:_\-\/. #]{3,199}" placeholder={t("admin.review.referencePlaceholder")} className="num h-8 w-48 text-xs" aria-label={t("withdraw.reference")} data-testid={testId ? `${testId}-reference` : undefined} />}
      {note && <Input name="note" placeholder={t("admin.review.notePlaceholder")} maxLength={300} className="h-8 w-36 text-xs" aria-label={t("common.note")} />}
      <SubmitButton size="sm" variant={variant} data-testid={testId}>{icon}{label}</SubmitButton>
    </ActionForm>
  );
}

export function RunEngineButton({ action }: { action: Action<{ created: number; amount: string; status: string }> }) {
  const { t, num } = useI18n();
  return (
    <ActionForm action={action} toastOnSuccess={false} onResult={(r) => r.ok && r.data && toast.success(t("admin.simulation.runDone", { created: r.data.created, amount: num(r.data.amount, 4) }))}>
      <SubmitButton data-testid="run-engine"><Play />{t("admin.simulation.runNow")}</SubmitButton>
    </ActionForm>
  );
}

type Field =
  | { kind: "text" | "number"; name: string; label: string; defaultValue?: string; required?: boolean; maxLength?: number; mono?: boolean; hint?: string; className?: string }
  | { kind: "textarea"; name: string; label: string; defaultValue?: string; required?: boolean; maxLength?: number; rows?: number; className?: string }
  | { kind: "select"; name: string; label: string; defaultValue?: string; options: { value: string; label: string }[]; className?: string }
  | { kind: "checkbox"; name: string; label: string; defaultChecked?: boolean; className?: string };

/** Declarative admin editor (plans, FAQ, announcements, content…). */
export function AdminForm({
  action, fields, hidden = {}, submitLabel, columns = 2, resetOnSuccess = false, testId,
}: {
  action: Action;
  fields: Field[];
  hidden?: Record<string, string>;
  submitLabel?: string;
  columns?: 1 | 2 | 3;
  resetOnSuccess?: boolean;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <ActionForm action={action} resetOnSuccess={resetOnSuccess} className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-3")}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {fields.map((f) => {
        if (f.kind === "checkbox") {
          return (
            <label key={f.name} className={cn("flex items-center gap-2 self-end pb-2 text-sm text-fg", f.className)}>
              <Checkbox name={f.name} defaultChecked={f.defaultChecked} />{f.label}
            </label>
          );
        }
        if (f.kind === "select") {
          return (
            <SelectField key={f.name} name={f.name} label={f.label} defaultValue={f.defaultValue} className={f.className}>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
          );
        }
        if (f.kind === "textarea") {
          return <TextAreaField key={f.name} name={f.name} label={f.label} defaultValue={f.defaultValue} required={f.required} maxLength={f.maxLength} rows={f.rows ?? 3} className={cn("sm:col-span-full", f.className)} />;
        }
        return (
          <TextField key={f.name} name={f.name} label={f.label} defaultValue={f.defaultValue} required={f.required} maxLength={f.maxLength} hint={f.hint}
            inputMode={f.kind === "number" ? "decimal" : undefined} className={cn(f.mono && "[&_input]:font-mono", f.className)} />
        );
      })}
      <div className="sm:col-span-full">
        <SubmitButton data-testid={testId}><Save />{submitLabel ?? t("common.save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Inline editor for a single platform setting. */
export function SettingRow({ action, settingKey, label, value, kind }: { action: Action; settingKey: string; label: string; value: string | number | boolean; kind: "boolean" | "number" | "decimal" | "text" }) {
  const { t } = useI18n();
  const [dirty, setDirty] = useState(false);
  return (
    <ActionForm action={action} onResult={(r) => r.ok && setDirty(false)} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <input type="hidden" name="key" value={settingKey} />
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{label}</p>
        <p className="num text-xs text-subtle">{settingKey}</p>
      </div>
      <div className="flex items-center gap-2">
        {kind === "boolean" ? (
          <label className="flex items-center gap-2 text-sm text-muted">
            <Checkbox name="value" defaultChecked={Boolean(value)} onChange={() => setDirty(true)} data-testid={`setting-${settingKey}`} />
            {Boolean(value) ? t("common.yes") : t("common.no")}
          </label>
        ) : (
          <Input name="value" defaultValue={String(value)} inputMode={kind === "number" ? "numeric" : kind === "text" ? "text" : "decimal"} className={kind === "text" ? "h-9 w-64 font-mono" : "h-9 w-36 font-mono"} onChange={() => setDirty(true)} data-testid={`setting-${settingKey}`} />
        )}
        <SubmitButton size="sm" variant={dirty ? "default" : "secondary"}><Save />{t("common.save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
