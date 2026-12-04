"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";

export function PageShell({
  title,
  onBack,
  right,
  children,
}: {
  title: string;
  /** Called instead of going home (e.g. to leave a running game). */
  onBack?: () => void;
  right?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const back = "flex h-10 w-10 items-center justify-center rounded-full text-2xl hover:bg-white/15";
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-felt-900/80 px-3 py-2 backdrop-blur">
        {onBack ? (
          <button type="button" onClick={onBack} className={back} aria-label={t("back")}>
            ←
          </button>
        ) : (
          <Link href="/" className={back} aria-label={t("back")}>
            ←
          </Link>
        )}
        <h1 className="flex-1 truncate text-lg font-bold">{title}</h1>
        {right}
      </header>
      <main className="flex flex-1 flex-col px-3 pb-6 pt-3">{children}</main>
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
      className="m-auto w-[min(92vw,34rem)] rounded-2xl bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/60"
    >
      <div className="max-h-[80dvh] overflow-y-auto p-5">
        <h2 className="mb-3 text-xl font-bold text-felt-800">{title}</h2>
        {children}
      </div>
      <div className="flex justify-end border-t px-5 py-3">
        <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 font-bold text-felt-800 hover:bg-felt-800/10">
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
  const pill = "rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold hover:bg-white/25";
  return (
    <div className="flex gap-2">
      <button type="button" className={pill} onClick={() => setSound(!sound)} aria-pressed={sound}>
        {sound ? "🔊" : "🔇"} <span className="sr-only">{t("sound")}</span>
      </button>
      <button type="button" className={pill} onClick={() => setLang(lang === "ko" ? "en" : "ko")}>
        🌐 {lang === "ko" ? "EN" : "한국어"}
      </button>
    </div>
  );
}

/** Score + countdown strip shown while a timed game runs. */
export function StatusBar({ score, remaining }: { score: number; remaining: number }) {
  const { t } = useI18n();
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="panel px-4 py-2 font-bold">
        {t("score")} <span className="text-gold-400">{score}</span>
      </div>
      <div className="flex flex-1 items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/30">
          <div
            className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${remaining <= 10 ? "bg-red-500" : "bg-gold-400"}`}
            style={{ width: `${(remaining / 60) * 100}%` }}
          />
        </div>
        <span className={`w-12 text-right font-mono font-bold tabular-nums ${remaining <= 10 ? "text-red-400" : ""}`}>
          {remaining}
          {t("seconds")}
        </span>
      </div>
    </div>
  );
}

export function PlayerCountPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="font-bold text-white/80">{t("playerCount")}</span>
      <div className="flex gap-2">
        {[2, 3, 4, 5, 6].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-pressed={value === n}
            className={`h-11 w-11 rounded-full text-lg font-bold transition ${value === n ? "bg-gold-400 text-felt-950" : "bg-white/15 hover:bg-white/25"}`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
