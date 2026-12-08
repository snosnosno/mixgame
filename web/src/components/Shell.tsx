"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";
import { GAME_SECONDS } from "@/lib/useCountdown";
import { IconBack, IconClose, IconGlobe, IconSoundOff, IconSoundOn } from "./Icons";

const iconBtn =
  "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 text-sm font-semibold text-white/90 transition hover:bg-white/[0.14] active:scale-95 focus-visible:outline-2 focus-visible:outline-gold-300";

export function PageShell({
  title,
  icon,
  onBack,
  backHref = "/",
  right,
  children,
}: {
  title: string;
  icon?: ReactNode;
  /** Called instead of going back (e.g. to leave a running game). */
  onBack?: () => void;
  /** Where the back link goes when there is no onBack (default: home). */
  backHref?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh w-full flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-felt-950/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2 px-3">
          {onBack ? (
            <button type="button" onClick={onBack} className={iconBtn} aria-label={t("back")}>
              <IconBack />
            </button>
          ) : (
            <Link href={backHref} className={iconBtn} aria-label={t("back")}>
              <IconBack />
            </Link>
          )}
          <h1 className="flex min-w-0 flex-1 items-center gap-2 text-[17px] font-bold tracking-tight">
            {icon && <span className="text-gold-400">{icon}</span>}
            <span className="truncate">{title}</span>
          </h1>
          {right ?? <SettingsButtons />}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-3 pb-8 pt-4 sm:px-5">{children}</main>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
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
      onClose={onClose}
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
      <div className="flex justify-end px-5 pb-5">
        <button type="button" onClick={onClose} className="btn-primary min-w-24">
          {t("confirm")}
        </button>
      </div>
    </dialog>
  );
}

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

/** Score chip + countdown shown while a timed game runs. */
export function StatusBar({ score, remaining, total = GAME_SECONDS, streak = 0 }: { score: number; remaining: number; total?: number; streak?: number }) {
  const { t } = useI18n();
  const low = remaining <= 10;
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <div className="mb-4 flex items-center gap-3">
      <div className="panel flex items-baseline gap-2 px-4 py-2">
        <span className="eyebrow">{t("score")}</span>
        <span key={score} className="tabular animate-pop text-2xl font-extrabold leading-none text-gold-300">
          {score}
        </span>
        {streak >= 2 && (
          <span key={`s${streak}`} className="tabular animate-pop whitespace-nowrap rounded-full bg-gold-400/20 px-2 py-0.5 text-xs font-extrabold text-gold-200">
            {t("streakN").replace("{n}", String(streak))}
          </span>
        )}
      </div>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/35">
        <div
          className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${low ? "bg-lose" : "bg-gradient-to-r from-gold-500 to-gold-300"}`}
          style={{ width: `${(remaining / total) * 100}%` }}
        />
      </div>
      <div className={`relative h-12 w-12 shrink-0 ${low ? "animate-shake text-lose" : "text-gold-300"}`} role="timer" aria-label={`${t("remainingTime")} ${remaining}${t("seconds")}`}>
        <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
          <circle cx="18" cy="18" r={r} fill="rgb(0 0 0 / 0.35)" stroke="rgb(255 255 255 / 0.08)" strokeWidth="3" />
          <circle
            cx="18"
            cy="18"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - remaining / total)}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
        <span className="tabular absolute inset-0 flex items-center justify-center text-sm font-extrabold">{remaining}</span>
      </div>
    </div>
  );
}

export function PlayerCountPicker({ value, onChange, min = 2, max = 6 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const { t } = useI18n();
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <fieldset className="flex flex-col items-center gap-2.5">
      <legend className="eyebrow mb-2.5 text-center">{t("playerCount")}</legend>
      <div className={`flex rounded-2xl border border-white/10 bg-felt-950/50 p-1 ${options.length > 6 ? "gap-0.5" : "gap-1"}`}>
        {options.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-pressed={value === n}
            className={`tabular h-11 rounded-xl text-lg font-bold transition ${options.length > 6 ? "w-10" : "w-12"} ${
              value === n ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Blind level for drills that offer one: each level, or random (a level drawn per question). */
export function BlindPicker({ levels, value, onChange }: { levels: readonly { small: number; big: number }[]; value: number | null; onChange: (big: number | null) => void }) {
  const { t } = useI18n();
  const options: { big: number | null; label: string }[] = [{ big: null, label: t("blindRandom") }, ...levels.map((b) => ({ big: b.big, label: `${b.small.toLocaleString("en-US")}/${b.big.toLocaleString("en-US")}` }))];
  return (
    <fieldset className="flex flex-col items-center gap-2.5">
      <legend className="eyebrow mb-2.5 text-center">{t("blindLevel")}</legend>
      <div className="flex max-w-full flex-wrap justify-center gap-1 rounded-2xl border border-white/10 bg-felt-950/50 p-1">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            onClick={() => onChange(o.big)}
            aria-pressed={value === o.big}
            className={`tabular h-10 rounded-xl px-2.5 text-[15px] font-bold transition ${
              value === o.big ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Shared start screen layout for the timed games. */
export function StartScreen({
  icon,
  title,
  description,
  highScore,
  children,
  actions,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  highScore?: number;
  children?: ReactNode;
  actions: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col items-center gap-7 text-center">
      <div className="flex flex-col items-center gap-3">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-400/10 text-gold-300 shadow-[0_0_40px_-10px_rgb(233_185_73/0.6)]">
          {icon}
        </div>
        <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
        <p className="max-w-sm text-[15px] leading-relaxed text-white/70">{description}</p>
      </div>
      {children}
      {highScore !== undefined && (
        <div className="flex items-center gap-2 rounded-full border border-gold-400/25 bg-felt-950/40 px-4 py-1.5">
          <span className="eyebrow">{t("highScore")}</span>
          <span className="tabular text-lg font-extrabold text-gold-300">{highScore}</span>
        </div>
      )}
      <div className="flex w-full flex-col gap-2.5 sm:flex-row-reverse sm:justify-center">{actions}</div>
    </div>
  );
}
