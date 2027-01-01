"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { fill } from "@/i18n/fill";
import { FIRST_GAME, GROUPS, groupFor, groupVariants, homeDrills, isGame } from "@/lib/groups";
import { recordKey } from "@/stores/records";
import { useSettings } from "@/stores/settings";
import { getVariant } from "@/poker/variants/registry";
import { useCreditToday, useCredits, useSignupBonus } from "@/stores/credits";
import { CREDITS_ENABLED, CREDITS_FROM } from "@/credits/enabled";
import { SettingsButtons } from "../Shell";
import { TabBar, TopMenu } from "../TabBar";
import { useProgressStats } from "../Progress";
import { AdBanner, CreditChip, PlayCost, SignupCard, WelcomeCard } from "../credits/Credits";
import { BusinessFooter } from "../BusinessInfo";
import { InstallCard } from "../InstallCard";
import { DailyRow } from "../daily/DailyCard";
import { IconDealing, IconSetup } from "../Icons";
import { StartLink } from "../StartLink";
import { HomeTable } from "./HomeTable";

/** What a player has to be told, one thing at a time. */
function Notice() {
  const { t } = useI18n();
  const { plays } = useProgressStats();
  const ready = useCredits((s) => s.ready);
  const welcomed = useCredits((s) => s.entries.some((e) => e.reason === "welcome"));
  const signupBonus = useSignupBonus();
  if (CREDITS_FROM)
    return (
      <p role="note" className="rounded-2xl border border-gold-400/35 bg-gold-400/10 px-3 py-2.5 text-sm leading-snug">
        {t("creditsNotice").replace("{date}", CREDITS_FROM)}
      </p>
    );
  if (plays === 0 && CREDITS_ENABLED && ready && welcomed) return <WelcomeCard />;
  if (plays === 0 && signupBonus) return <SignupCard />;
  return <InstallCard plays={plays} />;
}

/** The game: its group, then which one of the group. */
function GamePicker({ game }: { game: string }) {
  const { lang, t } = useI18n();
  const setGame = useSettings((s) => s.setGame);
  const group = groupFor(game);
  const games = groupVariants(group);
  return (
    <div role="group" aria-label={t("homePick")} className="flex flex-col gap-1.5">
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 flat:grid-cols-3 lg:grid-cols-3">
        {GROUPS.map((g) => {
          const on = g.id === group.id;
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              onClick={() => !on && setGame(g.variants[0])}
              className={`h-11 whitespace-nowrap rounded-xl px-1 text-sm font-extrabold tracking-tight transition active:scale-95 ${on ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "border border-white/10 bg-white/[0.05] text-white/85 hover:border-gold-400/40"}`}
            >
              {g.name[lang]}
            </button>
          );
        })}
      </div>
      <div className="flex gap-1 rounded-xl border border-white/10 bg-felt-950/50 p-1">
        {games.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={v.id === game}
            aria-label={v.name[lang]}
            onClick={() => setGame(v.id)}
            className={`h-10 min-w-0 flex-1 truncate rounded-lg px-1 text-sm font-bold transition ${v.id === game ? "bg-white/15 text-gold-200" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
          >
            {v.short}
          </button>
        ))}
      </div>
    </div>
  );
}

const tile = "flex min-h-[3.75rem] lg:min-h-[5.25rem] flex-col justify-center rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.08] to-white/[0.02] px-3 py-2 transition hover:border-gold-400/40 active:scale-[0.985]";

/** Every part of a hand that can be practised alone in this game, with my best score. */
function Drills({ game }: { game: string }) {
  const { t } = useI18n();
  const records = useSettings((s) => s.records);
  return (
    <ul className="grid grid-cols-2 gap-2">
      {homeDrills(getVariant(game)).map(({ drill, host }) => {
        const rec = records[recordKey(host, drill)];
        return (
          <li key={drill}>
            <StartLink href={`/games/${host}/${drill}/`} className={`${tile} h-full`}>
              <span className="font-extrabold leading-snug tracking-tight">{t(`drill_${drill}` as MessageKey)}</span>
              <span className="tabular break-keep text-xs leading-snug text-white/65">
                {rec && rec.total > 0 ? fill(t("homeRecord"), { best: Math.max(0, ...Object.values(rec.best)), acc: Math.round((rec.correct / rec.total) * 100) }) : t(`drillHint_${drill}` as MessageKey)}
              </span>
            </StartLink>
          </li>
        );
      })}
      <li className="odd:col-span-2">
        <StartLink href="/dealing/?kind=chips" className={`${tile} h-full`}>
          <span className="font-extrabold leading-snug tracking-tight">{t("dealKind_chips")}</span>
          <span className="break-keep text-xs leading-snug text-white/65">{t("homeHint_chipCount")}</span>
        </StartLink>
      </li>
    </ul>
  );
}

/** S1: the table of the game picked last. A whole hand, one part of it, or today's mix are one tap away. */
export function Home({ version }: { version: string }) {
  const { lang, t } = useI18n();
  const saved = useSettings((s) => s.game);
  const game = isGame(saved) ? saved : FIRST_GAME;
  const today = useCreditToday();
  const untimed = useSettings((s) => s.untimed);

  return (
    <div data-home className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pb-5 pt-2 flat:max-w-5xl lg:max-w-5xl">
        <header className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- static svg logo */}
            <img src="/logo.svg" alt="" width={36} height={36} className={`h-8 w-8 shrink-0 sm:h-9 sm:w-9 ${CREDITS_ENABLED ? "max-[429px]:hidden" : "max-[379px]:hidden"}`} />
            <h1 className="whitespace-nowrap text-lg font-black leading-tight tracking-tight sm:text-xl">{t("appTitle")}</h1>
          </span>
          <TopMenu tab="table" />
          <div className="flex shrink-0 gap-1 sm:gap-1.5">
            <CreditChip />
            <SettingsButtons />
          </div>
        </header>

        <main className="grid gap-3 pb-6 pt-2 flat:grid-cols-2 lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-6 lg:pt-4">
          <section aria-label={getVariant(game).name[lang]} className="flex flex-col gap-2">
            <div className="relative -mx-4 sm:mx-0">
              <HomeTable game={game} className="h-[clamp(9.5rem,24dvh,15rem)] sm:h-72 sm:rounded-3xl flat:h-40! lg:h-[22rem]" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent px-4 pb-2 pt-8 sm:rounded-b-3xl">
                <p className="min-w-0 text-lg font-black leading-tight tracking-tight text-gold-200">{getVariant(game).name[lang]}</p>
                <Link href={`/games/${game}/`} className="-my-2 inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-white/90 underline underline-offset-4">
                  {t("homeRules")}
                </Link>
              </div>
            </div>
            <GamePicker game={game} />
            <div className="flex gap-2">
              <StartLink href={`/dealing/?game=${game}`} className="btn-primary min-h-14 flex-1 text-lg">
                <IconDealing className="h-6 w-6" /> {t("homeDeal")}
              </StartLink>
              <Link href={`/dealing/?game=${game}`} aria-label={t("homeSetup")} title={t("homeSetup")} className="btn-ghost min-h-14 w-14 shrink-0 px-0">
                <IconSetup className="h-6 w-6" />
              </Link>
            </div>
          </section>

          <div className="flex flex-col gap-3">
            <section aria-labelledby="drills-title">
              <div className="mb-1.5 flex items-center justify-between gap-3 px-1">
                <h2 id="drills-title" className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold-300">
                  {t("homeDrills")}
                </h2>
                <PlayCost today={today} sink={untimed ? "untimed" : "play"} />
              </div>
              <Drills game={game} />
            </section>
            <DailyRow />
            <Notice />
            <AdBanner />
          </div>
        </main>
        <footer className="mt-auto flex flex-col gap-1">
          <p className="break-keep px-1 text-xs leading-relaxed text-white/60">{t("homeIntro")}</p>
          <BusinessFooter />
          <div className="flex min-h-11 items-center justify-center gap-3 text-xs font-medium text-white/55">
            <span>{t("madeBy")}</span>
            <span className="tabular">v{version}</span>
          </div>
        </footer>
      </div>
      <TabBar tab="table" />
    </div>
  );
}
