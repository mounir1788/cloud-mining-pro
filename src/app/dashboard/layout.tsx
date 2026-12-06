import type { ReactNode } from "react";
import {
  LayoutDashboard, ArrowDownToLine, ArrowUpFromLine, Cpu, Coins, ReceiptText, LifeBuoy, Bell, Settings, ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { can } from "@/server/auth/rbac";
import { unreadCount } from "@/server/services/notifications";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { user } = await requireUser();
  const { t } = await getI18n();
  const unread = await unreadCount(db, user.id);
  const items = [
    { href: "/dashboard", label: t("dash.nav.overview"), icon: <LayoutDashboard />, exact: true },
    { href: "/dashboard/deposit", label: t("dash.nav.deposit"), icon: <ArrowDownToLine /> },
    { href: "/dashboard/withdraw", label: t("dash.nav.withdraw"), icon: <ArrowUpFromLine /> },
    { href: "/dashboard/plans", label: t("dash.nav.plans"), icon: <Cpu /> },
    { href: "/dashboard/rewards", label: t("dash.nav.rewards"), icon: <Coins /> },
    { href: "/dashboard/transactions", label: t("dash.nav.transactions"), icon: <ReceiptText /> },
    { href: "/dashboard/support", label: t("dash.nav.support"), icon: <LifeBuoy /> },
    { href: "/dashboard/notifications", label: t("dash.nav.notifications"), icon: <Bell />, badge: unread },
    { href: "/dashboard/settings", label: t("dash.nav.settings"), icon: <Settings /> },
  ];
  const secondary = can(user.role.name, "admin:access") ? [{ href: "/admin", label: t("nav.admin"), icon: <ShieldCheck /> }] : [];
  return (
    <AppShell
      items={items}
      secondary={secondary}
      user={{ name: user.profile?.fullName ?? user.email, email: user.email, role: user.role.name }}
      title={t("nav.dashboard")}
      unread={unread}
      logoutLabel={t("nav.logout")}
      menuLabel={t("nav.menu")}
    >
      {children}
    </AppShell>
  );
}
