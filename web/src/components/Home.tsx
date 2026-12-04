"use client";

import Link from "next/link";
import { useState, type ComponentType } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { Modal, SettingsButtons } from "./Shell";
import { IconBoardReading, IconCalculator, IconChevron, IconChips, IconHeart, IconHiLow, IconInfo } from "./Icons";

const games: { href: string; title: MessageKey; description: MessageKey; Icon: ComponentType<{ className?: string }>; tag: string }[] = [
  { href: "/board-reading/", title: "boardReading", description: "boardReadingDescription", Icon: IconBoardReading, tag: "HIGH" },
  { href: "/hi-low/", title: "hiLowBoardReading", description: "hiLowBoardReadingDescription", Icon: IconHiLow, tag: "HI / LO" },
  { href: "/pot-limit/", title: "potLimitCalculation", description: "potLimitDescription", Icon: IconChips, tag: "POT" },
  { href: "/calculator/", title: "potLimitCalculator", description: "potLimitCalculatorDescription", Icon: IconCalculator, tag: "TOOL" },
];

export function Home({ version }: { version: string }) {
  const { t } = useI18n();
  const [info, setInfo] = useState<(typeof games)[number] | null>(null);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pb-5 pt-3">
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
        <SettingsButtons />
      </header>

      <main className="flex flex-1 flex-col justify-center gap-8 py-8">
        <div className="flex animate-fade-up flex-col items-center gap-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static svg logo */}
          <img src="/logo.svg" alt="" width={96} height={96} className="h-24 w-24 drop-shadow-[0_12px_24px_rgb(0_0_0/0.45)]" />
          <div>
            <p className="eyebrow mb-1.5">Pot-Limit Omaha Trainer</p>
            <h1 className="text-4xl font-black tracking-tight sm:text-5xl">{t("appTitle")}</h1>
          </div>
        </div>

        <ul className="flex flex-col gap-3">
          {games.map((g, i) => (
            <li key={g.href} className="relative animate-fade-up" style={{ animationDelay: `${80 + i * 60}ms`, animationFillMode: "both" }}>
              <Link
                href={g.href}
                className="group flex items-center gap-4 rounded-[22px] border border-white/[0.08] bg-gradient-to-b from-white/[0.07] to-white/[0.02] py-4 pl-4 pr-24 shadow-lift transition
                  hover:border-gold-400/40 hover:from-white/[0.1] active:scale-[0.985]"
              >
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-ivory to-ivory-edge text-felt-800 shadow-card">
                  <g.Icon className="h-8 w-8" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-[11px] font-extrabold tracking-[0.14em] text-gold-400">{g.tag}</span>
                  <span className="truncate text-lg font-extrabold tracking-tight sm:text-xl">{t(g.title)}</span>
                </span>
                <IconChevron className="absolute right-4 h-5 w-5 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
              </Link>
              <button
                type="button"
                onClick={() => setInfo(g)}
                aria-label={`${t(g.title)} ${t("gameDescription")}`}
                className="absolute right-12 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
              >
                <IconInfo className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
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
