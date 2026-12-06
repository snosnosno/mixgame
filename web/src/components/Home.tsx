"use client";

import Link from "next/link";
import { useState, type ComponentType } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { VARIANTS } from "@/poker/variants/registry";
import type { Family } from "@/poker/variants/spec";
import { playableDrills } from "@/drills/registry";
import { Modal, SettingsButtons } from "./Shell";
import { VariantBadges } from "./VariantBadges";
import { IconCalculator, IconChevron, IconHeart, IconInfo, IconSidePots, IconStats } from "./Icons";
import { DailyCard } from "./daily/DailyCard";

const FAMILIES: { id: Family; label: MessageKey }[] = [
  { id: "board", label: "familyBoard" },
  { id: "stud", label: "familyStud" },
  { id: "draw", label: "familyDraw" },
];

const tools: { href: string; title: MessageKey; description: MessageKey; Icon: ComponentType<{ className?: string }>; tag: string }[] = [
  { href: "/tools/pot-calculator/", title: "potLimitCalculator", description: "potLimitCalculatorDescription", Icon: IconCalculator, tag: "TOOL" },
  { href: "/tools/side-pot-calculator/", title: "sidePotCalculator", description: "sidePotCalculatorDescription", Icon: IconSidePots, tag: "TOOL" },
];

/** S1: pick a family, then a game; tools below. */
export function Home({ version }: { version: string }) {
  const { lang, t } = useI18n();
  const [family, setFamily] = useState<Family>("board");
  const [info, setInfo] = useState<(typeof tools)[number] | null>(null);
  const variants = VARIANTS.filter((v) => v.family === family);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-5 pt-3">
      <header className="flex items-center justify-between">
        <a
          href="https://qr.kakaopay.com/Ej7oKLuOO"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-[#fee500]/40 bg-[#fee500]/10 pl-2 pr-3.5 text-sm font-bold text-[#fee500] transition hover:bg-[#fee500]/20"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#fee500] text-black">
            <IconHeart className="h-3.5 w-3.5" />
          </span>
          {t("donate")}
        </a>
        <div className="flex gap-1.5">
          <Link
            href="/stats/"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 text-sm font-semibold text-white/90 transition hover:bg-white/[0.14] active:scale-95"
          >
            <IconStats className="h-[18px] w-[18px]" />
            <span className="text-xs font-bold">{t("statsTitle")}</span>
          </Link>
          <SettingsButtons />
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-7 py-7">
        <div className="flex animate-fade-up flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static svg logo */}
          <img src="/logo.svg" alt="" width={80} height={80} className="h-20 w-20 drop-shadow-[0_12px_24px_rgb(0_0_0/0.45)]" />
          <div>
            <p className="eyebrow mb-1.5">Dealer Master · {t("appTagline")}</p>
            <h1 className="text-4xl font-black tracking-tight sm:text-5xl">{t("appTitle")}</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/65">{t("appSubtitle")}</p>
          </div>
        </div>

        <section aria-label={t("dailyTitle")} className="animate-fade-up">
          <DailyCard />
        </section>

        <section>
          <div role="tablist" aria-label={t("drills")} className="mb-3 flex gap-1 rounded-2xl border border-white/10 bg-felt-950/50 p-1">
            {FAMILIES.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={family === f.id}
                onClick={() => setFamily(f.id)}
                className={`h-11 flex-1 rounded-xl text-[15px] font-bold transition ${
                  family === f.id ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "text-white/70 hover:bg-white/10 hover:text-white"
                }`}
              >
                {t(f.label)}
              </button>
            ))}
          </div>
          <ul role="tabpanel" className="grid gap-2.5 sm:grid-cols-2">
            {variants.map((v, i) => {
              const ready = playableDrills(v).length;
              return (
                <li key={v.id} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms`, animationFillMode: "both" }}>
                  <Link
                    href={`/games/${v.id}/`}
                    className="group flex min-h-[76px] items-center gap-3 rounded-[20px] border border-white/[0.08] bg-gradient-to-b from-white/[0.07] to-white/[0.02] px-4 py-3 shadow-lift transition hover:border-gold-400/40 active:scale-[0.985]"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="truncate text-[17px] font-extrabold tracking-tight">{v.name[lang]}</span>
                      <VariantBadges spec={v} />
                    </span>
                    <span className={`shrink-0 text-xs font-bold ${ready ? "text-gold-300" : "text-white/40"}`}>
                      {ready ? `${t("drills")} ${ready}` : t("comingSoon")}
                    </span>
                    <IconChevron className="h-5 w-5 shrink-0 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2 className="eyebrow mb-2 px-1">{t("tools")}</h2>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {tools.map((g) => (
              <li key={g.href} className="relative">
                <Link
                  href={g.href}
                  className="group flex items-center gap-3 rounded-[20px] border border-white/[0.08] bg-white/[0.03] py-3 pl-3 pr-20 transition hover:border-gold-400/40 active:scale-[0.985]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-ivory to-ivory-edge text-felt-800 shadow-card">
                    <g.Icon className="h-7 w-7" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[10px] font-extrabold tracking-[0.14em] text-gold-400">{g.tag}</span>
                    <span className="truncate font-extrabold tracking-tight">{t(g.title)}</span>
                  </span>
                  <IconChevron className="absolute right-4 h-5 w-5 text-white/40" />
                </Link>
                <button
                  type="button"
                  onClick={() => setInfo(g)}
                  aria-label={`${t(g.title)} ${t("gameDescription")}`}
                  className="absolute right-10 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
                >
                  <IconInfo className="h-5 w-5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="flex items-center justify-center gap-2 text-xs font-medium tracking-wide text-white/45">
        <span>{t("madeBy")}</span>
        <span aria-hidden>·</span>
        <span className="tabular">v{version}</span>
      </footer>

      <Modal open={info !== null} onClose={() => setInfo(null)} title={info ? t(info.title) : ""}>
        {info && <p>{t(info.description)}</p>}
      </Modal>
    </div>
  );
}
