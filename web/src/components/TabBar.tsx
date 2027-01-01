"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { IconBoardReading, IconCrown, IconDealing, IconStats } from "./Icons";

export type Tab = "table" | "challenge" | "rules" | "records";

const TABS: readonly { id: Tab; href: string; label: MessageKey; Icon: ComponentType<{ className?: string }> }[] = [
  { id: "table", href: "/", label: "tabTable", Icon: IconDealing },
  { id: "challenge", href: "/challenge/", label: "tabChallenge", Icon: IconCrown },
  { id: "rules", href: "/learn/", label: "tabRules", Icon: IconBoardReading },
  { id: "records", href: "/stats/", label: "tabRecords", Icon: IconStats },
];

/** The same menu in the header of the four main pages, where a computer has room for it. */
export function TopMenu({ tab }: { tab: Tab }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("tabMenu")} className="hidden lg:block">
      <ul className="flex gap-1">
        {TABS.map(({ id, href, label, Icon }) => (
          <li key={id}>
            <Link href={href} aria-current={id === tab ? "page" : undefined} className={`flex h-11 items-center gap-2 rounded-xl px-4 text-[15px] font-bold transition ${id === tab ? "bg-white/10 text-gold-300" : "text-white/70 hover:bg-white/[0.06] hover:text-white"}`}>
              <Icon className="h-5 w-5" />
              {t(label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The menu under the four main pages. Pages opened from them have a way back instead. */
export function TabBar({ tab }: { tab: Tab }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("tabMenu")} className="sticky bottom-0 z-30 lg:hidden border-t border-white/[0.08] bg-felt-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {TABS.map(({ id, href, label, Icon }) => (
          <li key={id}>
            <Link
              href={href}
              aria-current={id === tab ? "page" : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-bold transition active:scale-95 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-300 flat:h-11 ${id === tab ? "text-gold-300" : "text-white/65 hover:text-white"}`}
            >
              <Icon className="h-6 w-6 flat:h-5 flat:w-5" />
              {t(label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
