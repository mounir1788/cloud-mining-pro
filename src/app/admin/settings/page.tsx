import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/dashboard/ui";
import { SettingRow } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { getSettings, SETTING_DEFS, SETTING_KEYS } from "@/server/services/settings";
import { updateSettingAction } from "@/server/actions/admin";

export default async function AdminSettingsPage() {
  await requirePermission("admin:settings");
  const { t, live } = await getI18n();
  const settings = await getSettings(db);
  // The global pause has its own control (it first credits closed days): see the simulation page.
  // Live mode hides the simulation-only parameters; simulation mode hides the live ones.
  const SIM_ONLY = ["simulation.rewardMultiplier", "wallet.signupDemoCredit", "deposits.autoConfirm"];
  const keys = SETTING_KEYS.filter((k) => k !== "simulation.paused" && (live ? !SIM_ONLY.includes(k) : !k.startsWith("live.") && !k.startsWith("baridimob.")));
  return (
    <>
      <PageHeader title={t("admin.settings.title")} subtitle={t("admin.settings.saved")} demo={false} />
      <Card>
        <CardContent className="divide-y divide-border pt-2">
          {keys.map((k) => {
            const def = SETTING_DEFS[k].default;
            const kind = typeof def === "boolean" ? "boolean" : typeof def === "number" ? "number" : "decimal";
            return <SettingRow key={k} action={updateSettingAction} settingKey={k} label={t(`admin.settings.keys.${k}`)} value={settings[k]} kind={kind} />;
          })}
        </CardContent>
      </Card>
    </>
  );
}
