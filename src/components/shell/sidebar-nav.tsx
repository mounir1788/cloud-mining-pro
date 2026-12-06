"use client";

import type { ReactNode } from "react";
import { NavLink } from "@/components/layout/nav-link";

export type NavItem = { href: string; label: string; icon: ReactNode; exact?: boolean; badge?: number };

export function SidebarNav({ items, testId }: { items: NavItem[]; testId?: string }) {
  return (
    <nav className="grid gap-0.5" data-testid={testId}>
      {items.map((item) => (
        <NavLink
          key={item.href}
          href={item.href}
          exact={item.exact}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg [&_svg]:size-4 [&_svg]:shrink-0"
          activeClassName="bg-accent-soft text-accent-strong hover:bg-accent-soft hover:text-accent-strong"
        >
          {item.icon}
          <span className="flex-1 truncate">{item.label}</span>
          {!!item.badge && <span className="num rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-fg">{item.badge > 99 ? "99+" : item.badge}</span>}
        </NavLink>
      ))}
    </nav>
  );
}
