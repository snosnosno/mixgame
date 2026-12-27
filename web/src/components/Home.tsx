"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { COMMON_DRILLS, GROUPS, groupVariants, type GameGroup } from "@/lib/groups";
import { recordKey, type DrillRecord } from "@/stores/records";
import { useSettings } from "@/stores/settings";
import { SettingsButtons } from "./Shell";
import { IconBoardReading, IconCalculator, IconChevron, IconChips, IconCrown, IconDealing, IconHistory, IconHiLow, IconSidePots, IconStats } from "./Icons";
import { DailyCard } from "./daily/DailyCard";
import { RankCard, useProgressStats } from "./Progress";
import { AdBanner, CreditChip, SignupCard, WelcomeCard } from "./credits/Credits";
import { BusinessFooter } from "./BusinessInfo";
import { InstallCard } from "./InstallCard";
import { useNotes } from "@/stores/notes";
import { useAccess, useCreditToday, useCredits, useFreePlaysLeft, useSignupBonus } from "@/stores/credits";
import { CREDITS_ENABLED, CREDITS_FROM } from "@/credits/enabled";
import { EXAM_QUESTIONS, PASS_PERCENT } from "@/drills/exam/exam";

const FAMILY_TONE = {
  board: "bg-gold-400 text-felt-950",
  stud: "bg-stud text-white",
  draw: "bg-draw text-white",
} as const;

interface Extra {
  href: string;
  title: MessageKey;
  hint: MessageKey;
  Icon: ComponentType<{ className?: string }>;
}
const practice: Extra[] = [
  { href: "/dealing/", title: "dealing", hint: "homeHint_dealing", Icon: IconDealing },
  { href: "/dealing/?kind=chips", title: "dealKind_chips", hint: "homeHint_chipCount", Icon: IconChips },
  ...COMMON_DRILLS.map((c) => ({ href: `/games/${c.variant}/${c.drill}/`, title: `drill_${c.drill}` as MessageKey, hint: `homeHint_${c.drill}` as MessageKey, Icon: c.drill === "showdownOrder" ? IconHiLow : IconSidePots })),
];
const review: Extra[] = [
  { href: "/notes/", title: "notesTitle", hint: "homeHint_notes", Icon: IconHistory },
  { href: "/exam/", title: "examTitle", hint: "homeHint_exam", Icon: IconCrown },
];
const tools: Extra[] = [
  { href: "/tools/pot-calculator/", title: "potLimitCalculator", hint: "homeHint_potCalc", Icon: IconCalculator },
  { href: "/tools/side-pot-calculator/", title: "sidePotCalculator", hint: "homeHint_sidePotCalc", Icon: IconCalculator },
  { href: "/learn/", title: "learnTitle", hint: "homeHint_learn", Icon: IconBoardReading },
];
const sections: { title: MessageKey; items: Extra[] }[] = [
  { title: "homePractice", items: practice },
  { title: "homeReview", items: review },
  { title: "homeTools", items: tools },
];

/** Accuracy over every drill of the group's games, or null before the first answer. */
function groupAccuracy(g: GameGroup, records: Record<string, DrillRecord>): number | null {
  let total = 0;
  let correct = 0;
  for (const spec of groupVariants(g))
    for (const d of spec.drills) {
      const r = records[recordKey(spec.id, d)];
      if (r) {
        total += r.total;
        correct += r.correct;
      }
    }
  return total > 0 ? Math.round((correct / total) * 100) : null;
}

/** S1: today's mix, the six game groups, then dealer skills, review and tools. */
export function Home({ version }: { version: string }) {
  const { lang, t } = useI18n();
  const records = useSettings((s) => s.records);
  const progress = useProgressStats();
  const today = useCreditToday();
  const access = useAccess(today);
  const freeLeft = useFreePlaysLeft(today);
  const creditsReady = useCredits((s) => s.ready);
  const welcomed = useCredits((s) => s.entries.some((e) => e.reason === "welcome"));
  const signupBonus = useSignupBonus();
  const missed = useNotes((s) => s.notes.length);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-5 pt-3">
      <header className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- static svg logo */}
          <img src="/logo.svg" alt="" width={36} height={36} className={`h-8 w-8 shrink-0 sm:h-9 sm:w-9 ${CREDITS_ENABLED ? "max-[429px]:hidden" : "max-[379px]:hidden"}`} />
          <h1 className="whitespace-nowrap text-lg font-black leading-tight tracking-tight sm:text-xl">{t("appTitle")}</h1>
        </span>
        <div className="flex shrink-0 gap-1 sm:gap-1.5">
          <CreditChip />
          <Link
            href="/stats/"
            aria-label={t("statsTitle")}
            className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 text-sm font-semibold text-white/90 transition hover:bg-white/[0.14] active:scale-95"
          >
            <IconStats className="h-[18px] w-[18px]" />
            <span className="hidden text-xs font-bold sm:inline">{t("statsTitle")}</span>
          </Link>
          <SettingsButtons />
        </div>
      </header>
      {CREDITS_ENABLED && creditsReady && access === "freePlay" && (
        <p className="tabular mt-1 text-right text-xs font-bold text-gold-200/90">{t("playFree").replace("{n}", String(freeLeft))}</p>
      )}

      <main className="flex flex-1 flex-col gap-6 py-5">
        <p className="-mb-2 px-1 text-sm leading-snug text-white/75">{t("homeIntro")}</p>
        {CREDITS_ENABLED && creditsReady && welcomed && progress.plays === 0 && <WelcomeCard />}
        {signupBonus && progress.plays === 0 && <SignupCard />}
        <InstallCard plays={progress.plays} />
        {CREDITS_FROM && (
          <p role="note" className="-mb-2 rounded-2xl border border-gold-400/35 bg-gold-400/10 px-3 py-2.5 text-sm leading-snug">
            {t("creditsNotice").replace("{date}", CREDITS_FROM)}
          </p>
        )}
        {progress.plays > 0 && (
          <Link href="/stats/" className="-mb-2 block animate-fade-up transition hover:opacity-90 active:scale-[0.99]">
            <RankCard stats={progress} />
          </Link>
        )}
        <section aria-label={t("dailyTitle")} className="animate-fade-up">
          <DailyCard />
        </section>

        <section>
          <h2 className="eyebrow mb-2 px-1">{t("homeGames")}</h2>
          <ul className="grid grid-cols-2 gap-2.5">
            {GROUPS.map((g, i) => {
              const specs = groupVariants(g);
              const acc = groupAccuracy(g, records);
              return (
                <li key={g.id} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms`, animationFillMode: "both" }}>
                  <Link
                    href={`/games/${g.variants[0]}/`}
                    className="group flex h-full min-h-[104px] flex-col justify-between gap-2 rounded-[20px] border border-white/[0.08] bg-gradient-to-b from-white/[0.08] to-white/[0.02] p-3.5 shadow-lift transition hover:border-gold-400/40 active:scale-[0.985]"
                  >
                    <span className="flex items-start justify-between gap-1">
                      <span className="text-lg font-extrabold leading-tight tracking-tight">
                        {g.name[lang]}
                      </span>
                      <IconChevron className="mt-0.5 h-5 w-5 shrink-0 text-white/35 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
                    </span>
                    <span className="flex flex-wrap items-center gap-1">
                      {specs.map((s) => (
                        <span key={s.id} className={`rounded-md px-1.5 py-0.5 text-[11px] font-extrabold ${FAMILY_TONE[s.family]}`}>
                          {s.short}
                        </span>
                      ))}
                      {acc !== null && <span className="tabular ml-auto text-xs font-bold text-gold-300">{acc}%</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {sections.map(({ title, items }) => (
          <section key={title}>
            <h2 className="eyebrow mb-2 px-1">{t(title)}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {items.map((x) => (
                <li key={x.href}>
                  <Link
                    href={x.href}
                    className="group flex min-h-16 items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 transition hover:border-gold-400/40 active:scale-[0.985] sm:h-full"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-ivory to-ivory-edge text-felt-800 shadow-card">
                      <x.Icon className="h-6 w-6" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-extrabold tracking-tight">
                        {t(x.title)}
                      </span>
                      <span className="truncate text-xs text-white/60">
                        {t(x.hint === "homeHint_notes" && missed === 0 ? "homeHint_notesEmpty" : x.hint)
                          .replace("{n}", String(EXAM_QUESTIONS))
                          .replace("{pass}", String(PASS_PERCENT))
                          .replace("{count}", String(missed))}
                      </span>
                    </span>
                    <IconChevron className="h-5 w-5 shrink-0 text-white/35 sm:hidden" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <AdBanner />
      </main>
      <footer className="flex flex-col gap-1">
        <BusinessFooter />
        <div className="flex min-h-11 items-center justify-center gap-3 text-xs font-medium text-white/55">
          <span>{t("madeBy")}</span>
          <span className="tabular">v{version}</span>
        </div>
      </footer>
    </div>
  );
}
