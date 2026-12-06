import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8", className)}>
      <defs>
        <linearGradient id="cmp-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#0d1526" stroke="url(#cmp-g)" strokeWidth="1.5" />
      <path d="M9 19.5a5 5 0 0 1 1.4-9.8 6.5 6.5 0 0 1 12.3 1.6A4.2 4.2 0 0 1 22 19.5Z" fill="none" stroke="url(#cmp-g)" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13 23.5h6M16 19.5v4" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 font-semibold tracking-tight text-fg" aria-label="Cloud Mining Pro">
      <LogoMark />
      {!compact && (
        <span className="flex items-baseline gap-1.5 whitespace-nowrap" dir="ltr">
          Cloud Mining <span className="text-accent-strong">Pro</span>
        </span>
      )}
    </Link>
  );
}
