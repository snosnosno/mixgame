"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { fill } from "@/i18n/fill";
import { FIRST_GAME, GROUPS, groupFor, groupVariants, homeDrills, isGame } from "@/lib/groups";
import { recordKey } from "@/stores/records";
import { useSettings } from "@/stores/settings";
import { getVariant } from "@/poker/variants/registry";
import { useCreditToday, useCredits, useSignupBonus } from "@/stores/credits";
import { CREDITS_ENABLED, CREDITS_FROM } from "@/credits/enabled";
import { PageShell, SettingsButton } from "../Shell";
import { useProgressStats } from "../Progress";
import { AdBanner, CreditChip, PlayCost, SignupCard, WelcomeCard } from "../credits/Credits";
import { BusinessFooter } from "../BusinessInfo";
import { InstallCard } from "../InstallCard";
import { DailyRow } from "../daily/DailyCard";
import { IconChips, IconDealing, IconSetup } from "../Icons";
import { DRILL_ICONS } from "../drillIcons";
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
    <div role="group" aria-label={t("homePick")} className="panel p-1.5">
      <div className="grid grid-cols-3 gap-1">
        {GROUPS.map((g) => {
          const on = g.id === group.id;
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              onClick={() => !on && setGame(g.variants[0])}
              className={`h-11 whitespace-nowrap rounded-xl px-1 text-sm font-extrabold tracking-tight transition active:scale-95 ${on ? "bg-gold-400/15 text-gold-200 ring-1 ring-inset ring-gold-400/60" : "text-white/80 hover:bg-white/[0.06] hover:text-white"}`}
            >
              {g.name[lang]}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1 border-t border-white/[0.07] pt-1.5">
        {games.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={v.id === game}
            aria-label={v.name[lang]}
            onClick={() => setGame(v.id)}
            className={`h-11 min-w-0 flex-1 truncate rounded-xl px-1 text-sm font-bold transition ${v.id === game ? "bg-white/[0.12] text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"}`}
          >
            {v.short}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One practice: its picture, its name, and what it is or how it went. */
function DrillTile({ href, title, hint, Icon }: { href: string; title: string; hint: string; Icon: ComponentType<{ className?: string }> }) {
  return (
    <StartLink href={href} className="tile flex h-full min-h-28 flex-col gap-2 px-2.5 py-2.5 group-[:last-child:nth-child(3n+1)]/part:min-h-16 group-[:last-child:nth-child(3n+1)]/part:flex-row group-[:last-child:nth-child(3n+1)]/part:items-center lg:min-h-[9.25rem] lg:px-3.5 lg:py-3.5">
      <span className="icon-box h-9 w-9 lg:h-11 lg:w-11">
        <Icon className="h-6 w-6" />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="break-keep text-[15px] font-extrabold leading-tight tracking-tight">{title}</span>{" "}
        <span className="tabular line-clamp-2 break-keep text-xs leading-snug text-white/70">{hint}</span>
      </span>
    </StartLink>
  );
}

/** Every part of a hand that can be practised alone in this game, with my best score. */
function Drills({ game }: { game: string }) {
  const { t } = useI18n();
  const records = useSettings((s) => s.records);
  return (
    // The last row is filled: a seventh tile takes it whole, an eighth two thirds of it.
    <ul className="grid grid-cols-3 gap-2 [&>:last-child:nth-child(3n+1)]:col-span-3 [&>:last-child:nth-child(3n+2)]:col-span-2">
      {homeDrills(getVariant(game)).map(({ drill, host }) => {
        const rec = records[recordKey(host, drill)];
        return (
          <li key={drill} className="group/part">
            <DrillTile
              href={`/games/${host}/${drill}/`}
              title={t(`drill_${drill}` as MessageKey)}
              hint={rec && rec.total > 0 ? fill(t("homeRecord"), { best: Math.max(0, ...Object.values(rec.best)), acc: Math.round((rec.correct / rec.total) * 100) }) : t(`drillHint_${drill}` as MessageKey)}
              Icon={DRILL_ICONS[drill]}
            />
          </li>
        );
      })}
      <li className="group/part">
        <DrillTile href="/dealing/?kind=chips" title={t("dealKind_chips")} hint={t("homeHint_chipCount")} Icon={IconChips} />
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
    <PageShell
      title={t("appTitle")}
      tab="table"
      // eslint-disable-next-line @next/next/no-img-element -- static svg logo
      icon={<img src="/logo.svg" alt="" width={32} height={32} className={`h-8 w-8 ${CREDITS_ENABLED ? "max-[359px]:hidden" : ""}`} />}
      right={
        <>
          <CreditChip />
          <SettingsButton />
        </>
      }
      footer={
        <div className="flex flex-col gap-1">
          <p className="break-keep px-1 text-[13px] leading-relaxed text-white/65">{t("homeIntro")}</p>
          <BusinessFooter />
          <div className="flex min-h-11 items-center justify-center gap-3 text-xs font-medium text-white/60">
            <span>{t("madeBy")}</span>
            <span className="tabular">v{version}</span>
          </div>
        </div>
      }
    >
      <div className="grid gap-4 pb-6 flat:grid-cols-2 lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-6">
        <section aria-label={getVariant(game).name[lang]} className="flex flex-col gap-2.5">
          <div className="relative -mx-4 -mt-4 overflow-hidden sm:mx-0 sm:mt-0 sm:rounded-3xl [@media(max-height:760px)]:-mt-2 flat:mt-0!">
            <HomeTable game={game} className="h-[clamp(9.5rem,24dvh,15rem)] sm:h-72 flat:h-40! lg:h-[21rem]" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/85 to-transparent px-4 pb-2 pt-10">
              <p className="min-w-0 text-xl font-black leading-tight tracking-tight text-white lg:text-2xl">{getVariant(game).name[lang]}</p>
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

        <div className="flex flex-col gap-4">
          <section aria-labelledby="drills-title">
            <div className="mb-2 flex items-center justify-between gap-3 px-1">
              <h2 id="drills-title" className="section-title">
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
      </div>
    </PageShell>
  );
}
