import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { IconChevron } from "./Icons";

/** Pages to go to, as one surface with a hairline between the lines. Its children are <li>. */
export function LinkList({ children }: { children: ReactNode }) {
  return <ul className="panel divide-y divide-white/[0.07] overflow-hidden">{children}</ul>;
}

/** One line of a list of pages: what it is, and what it is for. */
export function LinkRow({ href, title, hint, note, Icon }: { href: string; title: string; hint?: ReactNode; /** A figure at the end of the line. */ note?: ReactNode; Icon?: ComponentType<{ className?: string }> }) {
  return (
    <Link href={href} className="group flex min-h-14 items-center gap-3 px-4 py-2.5 transition hover:bg-white/[0.05]">
      {Icon && (
        <span className="icon-box h-10 w-10">
          <Icon className="h-6 w-6" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-extrabold leading-snug tracking-tight">{title}</span>
        {hint && <span className="text-[13px] leading-snug text-white/70">{hint}</span>}
      </span>
      {note && <span className="tabular shrink-0 text-[13px] text-white/70">{note}</span>}
      <IconChevron className="h-5 w-5 shrink-0 text-white/45 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
    </Link>
  );
}
