import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { IconChevron } from "./Icons";

/** One line of a list of pages: what it is, and what it is for. */
export function LinkRow({ href, title, hint, Icon }: { href: string; title: string; hint?: ReactNode; Icon?: ComponentType<{ className?: string }> }) {
  return (
    <Link href={href} className="group flex min-h-16 items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 transition hover:border-gold-400/40 active:scale-[0.985]">
      {Icon && (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-ivory to-ivory-edge text-felt-800 shadow-card">
          <Icon className="h-6 w-6" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-extrabold leading-snug tracking-tight">{title}</span>
        {hint && <span className="text-xs leading-snug text-white/65">{hint}</span>}
      </span>
      <IconChevron className="h-5 w-5 shrink-0 text-white/35" />
    </Link>
  );
}
