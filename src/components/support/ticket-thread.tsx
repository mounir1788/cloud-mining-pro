import { Headset, User } from "lucide-react";
import { formatDateTime } from "@/i18n/format";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";

type T = (key: string, params?: Record<string, string | number>) => string;
type Message = { id: string; isStaff: boolean; body: string; createdAt: Date; author: { email: string; profile: { fullName: string } | null } };

export function TicketThread({ messages, t, locale, viewer }: { messages: Message[]; t: T; locale: Locale; viewer: "user" | "staff" }) {
  return (
    <ol className="grid gap-3" data-testid="ticket-thread">
      {messages.map((m) => {
        const mine = viewer === "staff" ? m.isStaff : !m.isStaff;
        return (
          <li key={m.id} className={cn("max-w-[90%] rounded-2xl border p-4", mine ? "ms-auto border-accent/30 bg-accent-soft" : "me-auto border-border bg-surface-2")}>
            <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              {m.isStaff ? <Headset className="size-3.5" aria-hidden /> : <User className="size-3.5" aria-hidden />}
              <span className="font-semibold text-fg">
                {m.isStaff ? (viewer === "staff" ? `${t("support.staff")} · ${m.author.profile?.fullName ?? m.author.email}` : t("support.staff"))
                  : viewer === "user" ? t("support.you") : (m.author.profile?.fullName ?? m.author.email)}
              </span>
              <span>{formatDateTime(m.createdAt, locale)}</span>
            </p>
            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-fg">{m.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
