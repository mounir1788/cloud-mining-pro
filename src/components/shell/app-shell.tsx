import type { ReactNode } from "react";
import { isLiveMode } from "@/lib/mode";
import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { MobileMenu } from "@/components/layout/mobile-menu";
import { Badge } from "@/components/ui/badge";
import { logoutAction } from "@/server/actions/auth";
import { SidebarNav, type NavItem } from "./sidebar-nav";

type ShellUser = { name: string; email: string; role: string };

/** Authenticated application frame (user dashboard and admin panel). */
export function AppShell({
  items, secondary, user, title, unread, children, logoutLabel, menuLabel, home = "/dashboard", tone = "user",
}: {
  items: NavItem[];
  secondary?: NavItem[];
  user: ShellUser;
  title: string;
  unread?: number;
  children: ReactNode;
  logoutLabel: string;
  menuLabel: string;
  home?: string;
  tone?: "user" | "admin";
}) {
  const nav = (
    <>
      <SidebarNav items={items} testId={tone === "admin" ? "admin-nav" : "dashboard-nav"} />
      {secondary && secondary.length > 0 && (
        <div className="mt-4 border-t border-border pt-4"><SidebarNav items={secondary} /></div>
      )}
    </>
  );
  return (
    <div className="flex flex-1">
      <aside className="sticky top-[30px] hidden h-[calc(100dvh-30px)] w-64 shrink-0 flex-col border-e border-border bg-surface/40 lg:flex">
        <div className="flex h-16 items-center gap-2 border-b border-border px-5">
          <Logo href={home} />
        </div>
        {tone === "admin" && <div className="px-5 pt-4"><Badge tone="info">{title}</Badge></div>}
        <div className="flex-1 overflow-y-auto p-3">{nav}</div>
        <div className="border-t border-border p-3">
          <div className="px-3 pb-2">
            <p className="truncate text-sm font-medium text-fg">{user.name}</p>
            <p className="truncate text-xs text-subtle">{user.email}</p>
          </div>
          <form action={logoutAction}>
            <button type="submit" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-surface-2 hover:text-fg" data-testid="logout">
              <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />{logoutLabel}
            </button>
          </form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-bg/80 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-2">
            <div className="lg:hidden">
              <MobileMenu title={menuLabel}>
                {nav}
                <form action={logoutAction} className="mt-4 border-t border-border pt-4">
                  <button type="submit" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-surface-2 hover:text-fg" data-testid="logout-mobile">
                    <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />{logoutLabel}
                  </button>
                </form>
              </MobileMenu>
            </div>
            <div className="lg:hidden"><Logo href={home} compact /></div>
            <p className="hidden truncate text-sm font-semibold text-fg sm:block lg:text-base">{title}</p>
          </div>
          <div className="flex items-center gap-1">
            {!isLiveMode() && <Badge tone="demo" className="hidden sm:inline-flex">DEMO</Badge>}
            <LanguageSwitcher />
            {tone === "user" && (
              <Link href="/dashboard/notifications" className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg" aria-label="Notifications" data-testid="notifications-bell">
                <Bell className="size-4" />
                {!!unread && <span className="num absolute -end-0.5 -top-0.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-4 text-accent-fg">{unread > 9 ? "9+" : unread}</span>}
              </Link>
            )}
            <span className="ms-1 hidden size-9 items-center justify-center rounded-full bg-surface-3 text-sm font-semibold text-fg sm:inline-flex" title={user.email} aria-hidden>
              {user.name.slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>
        <main id="main" className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
