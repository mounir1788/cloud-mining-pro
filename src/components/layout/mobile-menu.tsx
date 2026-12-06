"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { Menu, X } from "lucide-react";
import { useI18n } from "@/i18n/client";

/** Slide-over navigation for small screens (radix Dialog = focus trap + Esc). */
export function MobileMenu({ children, title }: { children: ReactNode; title: string }) {
  const pathname = usePathname();
  // Remember where the menu was opened: navigating to another page closes it.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const { t, dir } = useI18n();
  return (
    <Dialog.Root open={openedAt === pathname} onOpenChange={(o) => setOpenedAt(o ? pathname : null)}>
      <Dialog.Trigger className="inline-flex size-10 items-center justify-center rounded-lg text-fg hover:bg-surface-2" aria-label={t("nav.menu")} data-testid="mobile-menu-button">
        <Menu className="size-5" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm" />
        <Dialog.Content
          dir={dir}
          className="fixed inset-y-0 end-0 z-[80] flex w-[min(20rem,88vw)] flex-col gap-1 overflow-y-auto border-s border-border bg-surface p-4 shadow-2xl"
          data-testid="mobile-menu"
        >
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="text-sm font-semibold text-muted">{title}</Dialog.Title>
            <Dialog.Close className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label={t("common.close")}>
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
