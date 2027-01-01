import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { IconChevron } from "./Icons";

/** One line of a list of pages: what it is, and what it is for. */
export function LinkRow({ href, title, hint, Icon }: { href: string; title: string; hint?: ReactNode; Icon?: ComponentType<{ className?: string }> }) {
  return (
    <Link href={href} className="tile group flex h-full min-h-16 items-center gap-3 px-3 py-2.5">
      {Icon && (
        <span className="icon-box h-10 w-10">
          <Icon className="h-6 w-6" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-extrabold leading-snug tracking-tight">{title}</span>
        {hint && <span className="text-[13px] leading-snug text-white/70">{hint}</span>}
      </span>
      <IconChevron className="h-5 w-5 shrink-0 text-white/45 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
    </Link>
  );
}
