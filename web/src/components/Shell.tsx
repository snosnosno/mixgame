"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";
import { GAME_SECONDS } from "@/lib/useCountdown";
import { useHydrated } from "@/lib/useHydrated";
import type { MessageKey } from "@/i18n/messages";
import { streakHeat } from "@/stores/progress";
import { TabBar, TopMenu, type Tab } from "./TabBar";
import { IconBack, IconChevron, IconClose, IconGear, IconGlobe, IconSoundOff, IconSoundOn } from "./Icons";
import { Fold } from "./Fold";
import { Steps } from "./FirstHint";

const iconBtn =
  "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 text-sm font-semibold text-white/90 transition hover:bg-white/[0.14] active:scale-95 focus-visible:outline-2 focus-visible:outline-gold-300";

export function PageShell({
  title,
  game,
  icon,
  onBack,
  backHref = "/",
  right,
  titleTag: Title = "h1",
  view,
  wide,
  article,
  tab,
  children,
}: {
  title: string;
  /** The poker game being played: its full name large, then its tag and the title (the drill) under it. */
  game?: { short: string; name: string };
  icon?: ReactNode;
  /** Called instead of going back (e.g. to leave a running game). */
  onBack?: () => void;
  /** Where the back link goes when there is no onBack (default: home). */
  backHref?: string;
  right?: ReactNode;
  /** "p" when the page has its own h1 (a guide's title), so there is only one. */
  titleTag?: "h1" | "p";
  /** What is on screen (phase, question): a new one starts at the top, not where the last one was scrolled to. */
  view?: string;
  /** Play screens: more room on a computer, and only the sound within reach. */
  wide?: boolean;
  /** A long text with its contents beside it on a computer. */
  article?: boolean;
  /** One of the four main pages: the menu instead of a way back. */
  tab?: Tab;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const lastView = useRef(view);
  useLayoutEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [view]);
  const width = wide || tab || article ? "max-w-3xl lg:max-w-5xl" : "max-w-3xl";
  return (
    <div className="flex min-h-dvh w-full flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-felt-950/85 backdrop-blur-xl">
        <div className={`mx-auto flex h-16 w-full flat:h-12 ${width} items-center gap-2 ${tab ? "px-4 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr]" : "px-3"}`}>
          {tab ? null : onBack ? (
            <button type="button" onClick={onBack} className={iconBtn} aria-label={t("back")}>
              <IconBack />
            </button>
          ) : (
            <Link href={backHref} className={iconBtn} aria-label={t("back")}>
              <IconBack />
            </Link>
          )}
          <Title className={`flex min-w-0 flex-1 items-center gap-2 font-bold tracking-tight ${wide || tab ? "text-xl font-black" : "text-[17px]"}`}>
            {game ? (
              <span className="min-w-0">
                {/* Long names (double board HI/LO) go smaller and onto two lines instead of being cut. */}
                <span className={`block break-keep font-black leading-[1.15] text-gold-300 ${game.name.length > 17 ? "text-[15px] sm:text-[22px]" : game.name.length > 9 ? "text-[17px] sm:text-[22px]" : "text-[22px]"}`}>{game.name}</span>
                <span className="mt-0.5 flex items-center gap-1.5 leading-tight">
                  {game.name !== game.short && <span className="shrink-0 rounded-md bg-gold-400 px-1.5 text-xs font-extrabold leading-[1.4] text-felt-950">{game.short}</span>}
                  <span className="truncate text-[15px] text-white">{title}</span>
                </span>
              </span>
            ) : (
              <>
                {icon && <span className="shrink-0 text-gold-400">{icon}</span>}
                <span className={tab ? "whitespace-nowrap" : "line-clamp-2 break-keep leading-tight"}>{title}</span>
              </>
            )}
          </Title>
          {tab && <TopMenu tab={tab} />}
          <div className="flex shrink-0 justify-end gap-1.5">{right ?? (wide ? <SoundButton /> : <SettingsButton />)}</div>
        </div>
      </header>
      <main className={`mx-auto flex w-full ${width} flex-1 flex-col pb-8 pt-4 has-[[data-dock],[data-dock-room]]:pb-0 sm:has-[[data-dock],[data-dock-room]]:pb-4 [@media(max-height:760px)]:pt-2 flat:pt-1! ${tab ? "px-4 sm:px-6 lg:pt-6" : "px-3 sm:px-5"}`}>{children}</main>
      {tab && <TabBar tab={tab} />}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  actions,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  /** In place of the single "OK" that closes it. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      // The event comes late: by then the window may be open again.
      onClose={() => !ref.current?.open && onClose()}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(92vw,34rem)] overflow-hidden rounded-3xl border border-black/5 bg-ivory p-0 text-felt-950 shadow-2xl backdrop:bg-felt-950/70 backdrop:backdrop-blur-sm open:animate-pop"
    >
      <div className="flex items-center justify-between gap-3 border-b border-felt-950/10 px-5 py-4">
        <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-felt-950/60 hover:bg-felt-950/5 hover:text-felt-950"
        >
          <IconClose />
        </button>
      </div>
      <div className="max-h-[70dvh] overflow-y-auto px-5 py-4 text-[15px] leading-relaxed text-felt-950/85">{children}</div>
      <div className="flex justify-end gap-2 px-5 pb-5">
        {actions ?? (
          <button type="button" onClick={onClose} className="btn-primary min-w-24">
            {t("confirm")}
          </button>
        )}
      </div>
    </dialog>
  );
}

/** During a round: only the sound. */
export function SoundButton() {
  const { t } = useI18n();
  const sound = useSettings((s) => s.sound);
  const setSound = useSettings((s) => s.setSound);
  return (
    <button type="button" className={iconBtn} onClick={() => setSound(!sound)} aria-pressed={sound} aria-label={`${t("sound")} ${sound ? t("on") : t("off")}`}>
      {sound ? <IconSoundOn /> : <IconSoundOff className="h-5 w-5 text-white/50" />}
    </button>
  );
}

/** Home: sound and language side by side. */
export function SettingsButtons() {
  const { lang, t } = useI18n();
  const setLang = useSettings((s) => s.setLang);
  const sound = useSettings((s) => s.sound);
  const setSound = useSettings((s) => s.setSound);
  return (
    <div className="flex gap-1.5">
      <button
        type="button"
        className={iconBtn}
        onClick={() => setSound(!sound)}
        aria-pressed={sound}
        aria-label={`${t("sound")} ${sound ? t("on") : t("off")}`}
      >
        {sound ? <IconSoundOn /> : <IconSoundOff className="h-5 w-5 text-white/50" />}
      </button>
      <button type="button" className={iconBtn} onClick={() => setLang(lang === "ko" ? "en" : "ko")} aria-label={`${lang === "ko" ? "EN" : "한국어"} · ${t("language")}`}>
        <IconGlobe className="h-[18px] w-[18px]" />
        <span className="pr-0.5 text-xs font-bold tracking-wide">{lang === "ko" ? "EN" : "한국어"}</span>
      </button>
    </div>
  );
}

const LANGS = [
  { id: "ko", name: "한국어" },
  { id: "en", name: "English" },
] as const;

/** Sound and language, in one window opened from the header of every page. */
export function SettingsButton() {
  const { lang, t } = useI18n();
  const setLang = useSettings((s) => s.setLang);
  const sound = useSettings((s) => s.sound);
  const setSound = useSettings((s) => s.setSound);
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Named in both languages: whoever cannot read this page has to find it. */}
      <button type="button" className={iconBtn} onClick={() => setOpen(true)} aria-label={`${t("settingsTitle")} · Language`}>
        <IconGear />
      </button>
      <Modal open={open} title={t("settingsTitle")} onClose={() => setOpen(false)}>
        <div className="flex flex-col divide-y divide-felt-950/10">
          <button type="button" role="switch" aria-checked={sound} onClick={() => setSound(!sound)} className="flex min-h-14 items-center justify-between gap-3 text-left font-bold text-felt-950">
            {t("sound")}
            <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${sound ? "justify-end bg-felt-600" : "justify-start bg-felt-950/25"}`}>
              <span className="size-5 rounded-full bg-white shadow" />
            </span>
          </button>
          <div role="group" aria-label={t("language")} className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2">
            <span className="font-bold text-felt-950">{lang === "ko" ? "언어 · Language" : "Language · 언어"}</span>
            <span className="flex gap-1 rounded-xl bg-felt-950/10 p-1">
              {LANGS.map((l) => (
                <button key={l.id} type="button" lang={l.id} aria-pressed={l.id === lang} onClick={() => setLang(l.id)} className={`h-11 rounded-lg px-4 text-sm font-bold transition ${l.id === lang ? "bg-felt-700 text-white" : "text-felt-950/75 hover:bg-felt-950/10"}`}>
                  {l.name}
                </button>
              ))}
            </span>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Streak chip colors as the streak heats up (stores/progress.ts streakHeat). */
const HEAT_TONE = [
  "bg-gold-400/20 text-gold-200",
  "bg-orange-400/25 text-orange-100 ring-1 ring-orange-300/40",
  "bg-orange-500/35 text-white ring-1 ring-orange-300/60",
  "bg-gradient-to-r from-red-500 to-orange-400 text-white shadow-[0_0_14px_rgb(249_115_22/0.6)]",
] as const;

/** A short banner when the streak reaches a milestone (3, 5, 10 … in a row). Decorative: the verdict is read out already. */
export function StreakBanner({ streak }: { streak: number }) {
  const { t } = useI18n();
  const heat = Math.max(1, streakHeat(streak));
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-[4.25rem] z-40 flex justify-center">
      <div className={`animate-combo rounded-full px-5 py-2 text-center text-lg font-black tracking-tight shadow-lift ${HEAT_TONE[heat]}`}>
        🔥 {t("streakN").replace("{n}", String(streak))} · {t(`streakHot_${heat}` as MessageKey)}
      </div>
    </div>
  );
}

/** Score and countdown (or which question) over the table of a running round. */
export function StatusBar({ score, remaining, total = GAME_SECONDS, streak = 0, count }: { score: number; remaining: number; total?: number; streak?: number; /** Without the clock: which question of how many. */ count?: { n: number; of: number } }) {
  const { t } = useI18n();
  const low = !count && remaining <= 10;
  const figure = "tabular shrink-0 text-xl font-extrabold leading-none";
  return (
    <div className="mb-2 flex h-9 items-center gap-3 px-1 [@media(max-height:760px)]:mb-1.5 [@media(max-height:760px)]:h-8 flat:mb-1! flat:h-7!">
      <div className="flex items-center gap-1.5">
        <span className="text-[13px] font-bold text-white/70">{t("score")}</span>
        <span key={score} data-score className={`${figure} animate-pop text-gold-300`}>
          {score}
        </span>
        {streak >= 2 && (
          <span key={`s${streak}`} className={`tabular animate-pop whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-extrabold ${HEAT_TONE[streakHeat(streak)]}`}>
            {streak >= 3 && <span aria-hidden>🔥 </span>}
            {t("streakN").replace("{n}", String(streak))}
          </span>
        )}
      </div>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/40">
        <div
          className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${low ? "bg-lose" : "bg-gold-400"}`}
          style={{ width: `${(count ? count.n / count.of : remaining / total) * 100}%` }}
        />
      </div>
      {count ? (
        <span className="tabular shrink-0 text-base font-extrabold text-white">
          {count.n} / {count.of}
        </span>
      ) : (
        <div className={`${figure} min-w-7 text-right ${low ? "animate-shake text-lose" : "text-white"}`} role="timer" aria-label={`${t("remainingTime")} ${remaining}${t("seconds")}`}>
          {remaining}
        </div>
      )}
    </div>
  );
}

export function PlayerCountPicker({ value, onChange, min = 2, max = 6 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const { t } = useI18n();
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <fieldset className="w-full min-w-0">
      <legend className="mb-2 text-sm font-bold text-white/80">{t("playerCount")}</legend>
      <div className="flex gap-0.5 rounded-xl border border-white/10 bg-felt-950/50 p-1">
        {options.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-pressed={value === n}
            className={`tabular h-11 min-w-0 flex-1 rounded-lg text-lg font-bold transition ${
              value === n ? "bg-gold-400/15 text-gold-200 ring-1 ring-inset ring-gold-400/60" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** One choice of a start screen out of a list: what it is on the left, the list on the right. */
export function SelectRow({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: readonly { value: string; name: string }[] }) {
  return (
    <label className="flex w-full items-center justify-between gap-3">
      <span className="shrink-0 text-sm font-bold text-white/80">{label}</span>
      <span className="relative w-52 min-w-0">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="tabular h-11 w-full appearance-none truncate rounded-xl border border-white/15 bg-felt-950/60 pl-3.5 pr-9 text-base font-bold text-ivory outline-none transition hover:border-gold-400/50 focus-visible:border-gold-400 focus-visible:ring-2 focus-visible:ring-gold-400/30"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} className="bg-felt-950 text-ivory">
              {o.name}
            </option>
          ))}
        </select>
        <IconChevron className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rotate-90 text-gold-300" />
      </span>
    </label>
  );
}

/** Blind level for drills that offer one: random (a level drawn per question) or one level. */
export function BlindPicker({ levels, value, onChange }: { levels: readonly { small: number; big: number }[]; value: number | null; onChange: (big: number | null) => void }) {
  const { t } = useI18n();
  const fmt = (n: number) => n.toLocaleString("en-US");
  return (
    <SelectRow
      label={t("blindLevel")}
      value={value === null ? "" : String(value)}
      onChange={(v) => onChange(v === "" ? null : Number(v))}
      options={[{ value: "", name: t("blindRandom") }, ...levels.map((b) => ({ value: String(b.big), name: `${fmt(b.small)} / ${fmt(b.big)}` }))]}
    />
  );
}

/** The setup of a round: who plays and how. A practice picked from a menu starts without it (lib/startNow.ts). */
export function StartScreen({
  icon,
  title,
  steps,
  note,
  highScore,
  children,
  actions,
}: {
  icon: ReactNode;
  title: string;
  /** How it is done: closed here, and shown over the table the first time (FirstHint). */
  steps: readonly string[];
  note: string;
  highScore?: number;
  children?: ReactNode;
  actions: ReactNode;
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  return (
    <div className="mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col gap-3 [@media(max-height:760px)]:mt-0">
      <div className="panel flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="icon-box h-12 w-12">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 className="text-balance text-xl font-extrabold leading-tight tracking-tight">{title}</h2>
            {highScore !== undefined && (
              <p className="mt-0.5 flex items-baseline gap-1.5 text-sm text-white/70">
                <span>{t("highScore")}</span>
                <b className="tabular text-base font-extrabold text-gold-300">{highScore}</b>
              </p>
            )}
          </div>
        </div>
        {/* A choice made before the page listens would be lost, and another round than the picked one started. */}
        <fieldset disabled={!hydrated} className="contents">
          {children}
          {actions}
        </fieldset>
      </div>
      <div className="w-full text-left">
        <Fold title={t("howTo")}>
          <Steps steps={steps} />
          <p className="text-[13px] leading-relaxed text-white/75">{note}</p>
        </Fold>
      </div>
    </div>
  );
}
