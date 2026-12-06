"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { Check, Globe } from "lucide-react";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { setLocaleAction } from "@/server/actions/locale";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, t, dir } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <DropdownMenu.Root dir={dir}>
      <DropdownMenu.Trigger
        className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted hover:bg-surface-2 hover:text-fg", pending && "opacity-60", className)}
        aria-label={t("common.language")}
        data-testid="language-switcher"
      >
        <Globe className="size-4" aria-hidden />
        <span className="uppercase">{locale}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-[60] min-w-40 rounded-xl border border-border bg-surface-2 p-1 shadow-2xl">
          {LOCALES.map((l) => (
            <DropdownMenu.Item
              key={l}
              lang={l}
              data-testid={`lang-${l}`}
              onSelect={() => start(async () => { await setLocaleAction(l); router.refresh(); })}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-fg outline-none data-[highlighted]:bg-surface-3"
            >
              {LOCALE_LABELS[l]}
              {l === locale && <Check className="size-4 text-accent" aria-hidden />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
