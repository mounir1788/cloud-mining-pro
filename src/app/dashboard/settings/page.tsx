import type { Metadata } from "next";
import { Monitor } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/dashboard/ui";
import { ChangePasswordForm, ProfileForm, RevokeOthersButton, RevokeSessionButton, TwoFactorSection } from "@/components/dashboard/settings-forms";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { listActiveSessions } from "@/server/auth/sessions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("settings.title") };
}

function shortAgent(ua: string | null) {
  if (!ua) return "—";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} · ${os}` : browser;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ require2fa?: string }> }) {
  const { user, session } = await requireUser();
  const { t, locale } = await getI18n();
  const sessions = await listActiveSessions(db, user.id);
  const { require2fa } = await searchParams;
  return (
    <>
      <PageHeader title={t("settings.title")} demo={false} />
      {require2fa === "1" && <Alert tone="warning" className="mb-6">{t("settings.adminRequires2fa")}</Alert>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("settings.profile")}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-2">
              <span className="num">{user.email}</span>
              <Badge tone={user.emailVerifiedAt ? "success" : "warning"}>{user.emailVerifiedAt ? t("settings.emailVerified") : t("settings.emailNotVerified")}</Badge>
              <Badge tone="neutral">{user.role.name}</Badge>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm profile={{ fullName: user.profile?.fullName ?? "", country: user.profile?.country ?? "", phone: user.profile?.phone ?? "", locale: user.profile?.locale ?? locale }} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("settings.changePassword")}</CardTitle></CardHeader>
          <CardContent><ChangePasswordForm /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("settings.twoFactor")}</CardTitle></CardHeader>
          <CardContent><TwoFactorSection enabled={user.twoFactorEnabled} /></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t("settings.sessions")}</CardTitle>
            {sessions.length > 1 && <RevokeOthersButton />}
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border" data-testid="session-list">
              {sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Monitor className="size-4 shrink-0 text-subtle" aria-hidden />
                    <div className="min-w-0">
                      <p className="truncate text-sm text-fg">{shortAgent(s.userAgent)} {s.id === session.id && <Badge tone="success" className="ms-1">{t("settings.current")}</Badge>}</p>
                      <p className="text-xs text-subtle"><span className="num">{s.ip ?? "—"}</span> · {t("settings.lastSeen")}: {formatDateTime(s.lastSeenAt, locale)}</p>
                    </div>
                  </div>
                  {s.id !== session.id && <RevokeSessionButton sessionId={s.id} />}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
