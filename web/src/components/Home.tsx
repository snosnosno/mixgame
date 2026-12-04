"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { Modal, SettingsButtons } from "./Shell";

const games: { href: string; title: MessageKey; description: MessageKey; icon: string }[] = [
  { href: "/board-reading/", title: "boardReading", description: "boardReadingDescription", icon: "🃏" },
  { href: "/hi-low/", title: "hiLowBoardReading", description: "hiLowBoardReadingDescription", icon: "⚖️" },
  { href: "/pot-limit/", title: "potLimitCalculation", description: "potLimitDescription", icon: "💰" },
  { href: "/calculator/", title: "potLimitCalculator", description: "potLimitCalculatorDescription", icon: "🧮" },
];

export function Home({ version }: { version: string }) {
  const { t } = useI18n();
  const [info, setInfo] = useState<(typeof games)[number] | null>(null);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 py-4">
      <header className="flex items-center justify-between">
        <a
          href="https://qr.kakaopay.com/Ej7oKLuOO"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-full bg-yellow-300 px-3 py-1.5 text-sm font-bold text-black shadow hover:bg-yellow-200"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo */}
          <img src="/kakao_pay.jpg" alt="" width={36} height={16} className="h-4 w-auto" />
          {t("donate")}
        </a>
        <SettingsButtons />
      </header>

      <main className="flex flex-1 flex-col justify-center gap-4 py-8">
        <h1 className="mb-4 text-center text-4xl font-extrabold tracking-tight drop-shadow-lg sm:text-5xl">{t("appTitle")}</h1>
        {games.map((g) => (
          <div key={g.href} className="relative">
            <Link
              href={g.href}
              className="flex items-center gap-4 rounded-2xl bg-white px-5 py-5 pr-20 text-felt-800 shadow-xl transition hover:-translate-y-0.5 hover:shadow-2xl active:scale-[0.98]"
            >
              <span className="text-3xl" aria-hidden>
                {g.icon}
              </span>
              <span className="text-xl font-extrabold sm:text-2xl">{t(g.title)}</span>
            </Link>
            <button
              type="button"
              onClick={() => setInfo(g)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl bg-gold-400 px-2.5 py-1.5 text-xs font-bold text-felt-950 shadow hover:bg-gold-500"
            >
              ? {t("gameDescription")}
            </button>
          </div>
        ))}
      </main>

      <footer className="text-right text-sm font-medium tracking-wide text-white/70">
        {t("madeBy")} | v{version}
      </footer>

      <Modal open={info !== null} onClose={() => setInfo(null)} title={info ? t(info.title) : ""}>
        {info && <p className="leading-relaxed">{t(info.description)}</p>}
      </Modal>
    </div>
  );
}
