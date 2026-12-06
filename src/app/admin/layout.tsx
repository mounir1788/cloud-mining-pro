import type { ReactNode } from "react";
import {
  LayoutDashboard, Users, ArrowDownToLine, ArrowUpFromLine, Cpu, Activity, SlidersHorizontal, ScrollText, HelpCircle, FileText, Megaphone, LifeBuoy, Mail, ArrowLeft,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { getI18n } from "@/i18n/server";
import { requirePermission } from "@/server/auth/current";
import { can, type Permission } from "@/server/auth/rbac";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { user } = await requirePermission("admin:access");
  const { t } = await getI18n();
  const role = user.role.name;
  const all: { href: string; key: string; icon: ReactNode; perm: Permission; exact?: boolean }[] = [
    { href: "/admin", key: "overview", icon: <LayoutDashboard />, perm: "admin:access", exact: true },
    { href: "/admin/users", key: "users", icon: <Users />, perm: "admin:users" },
    { href: "/admin/deposits", key: "deposits", icon: <ArrowDownToLine />, perm: "admin:finance" },
    { href: "/admin/withdrawals", key: "withdrawals", icon: <ArrowUpFromLine />, perm: "admin:finance" },
    { href: "/admin/plans", key: "plans", icon: <Cpu />, perm: "admin:plans" },
    { href: "/admin/simulation", key: "simulation", icon: <Activity />, perm: "admin:simulation" },
    { href: "/admin/settings", key: "settings", icon: <SlidersHorizontal />, perm: "admin:settings" },
    { href: "/admin/logs", key: "logs", icon: <ScrollText />, perm: "admin:logs" },
    { href: "/admin/faq", key: "faq", icon: <HelpCircle />, perm: "admin:cms" },
    { href: "/admin/content", key: "content", icon: <FileText />, perm: "admin:cms" },
    { href: "/admin/announcements", key: "announcements", icon: <Megaphone />, perm: "admin:cms" },
    { href: "/admin/support", key: "support", icon: <LifeBuoy />, perm: "support:manage" },
    { href: "/admin/emails", key: "emails", icon: <Mail />, perm: "admin:logs" },
  ];
  const items = all.filter((i) => can(role, i.perm)).map((i) => ({ href: i.href, label: t(`admin.nav.${i.key}`), icon: i.icon, exact: i.exact }));
  return (
    <AppShell
      tone="admin"
      home="/admin"
      items={items}
      secondary={[{ href: "/dashboard", label: t("admin.nav.backToApp"), icon: <ArrowLeft className="rtl:rotate-180" />, exact: true }]}
      user={{ name: user.profile?.fullName ?? user.email, email: user.email, role }}
      title={t("admin.title")}
      logoutLabel={t("nav.logout")}
      menuLabel={t("nav.menu")}
    >
      {children}
    </AppShell>
  );
}
