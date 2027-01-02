"use client";

import { useEffect, useState } from "react";
import { COSTS, THEMES, type ThemeId } from "@/credits/catalog";
import { boughtTheme } from "@/credits/ledger";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { paintTheme, useActiveTheme, useCredits, useCreditState } from "@/stores/credits";
import { useSettings } from "@/stores/settings";
import { useCreditError } from "./Credits";

/** Table themes: a preview paints the whole page; buying (credits, once) is a separate button below them. */
export function Themes() {
  const { t } = useI18n();
  const entries = useCredits((s) => s.entries);
  const spend = useCredits((s) => s.spend);
  const setTheme = useSettings((s) => s.setTheme);
  const active = useActiveTheme();
  const { total } = useCreditState();
  const errorText = useCreditError();
  const [preview, setPreview] = useState<ThemeId | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!preview) return;
    paintTheme(preview);
    return () => paintTheme(active);
  }, [preview, active]);

  const cost = String(COSTS.theme);
  const buy = async (id: ThemeId) => {
    setBusy(true);
    setMessage("");
    const r = await spend("theme", id);
    setBusy(false);
    if (!r.ok) return setMessage(errorText(r.error));
    track("theme-buy", id);
    setTheme(id);
    setPreview(null);
  };
  const use = (id: ThemeId | null) => {
    setPreview(null);
    setMessage("");
    setTheme(id);
  };

  return (
    <section id="themes" className="panel flex scroll-mt-4 flex-col gap-3 p-4" aria-labelledby="themes-title">
      <h2 id="themes-title" className="text-lg font-extrabold">
        {t("themeTitle")}
      </h2>
      <p className="text-sm leading-snug text-white/80">{t("themeBody").replace("{n}", cost)}</p>
      <ul className="grid grid-cols-3 gap-2">
        {([null, ...THEMES] as const).map((id) => {
          const name = t(`themeName_${id ?? "felt"}`);
          const owned = id === null || boughtTheme(entries, id);
          const previewing = id !== null && preview === id && !owned;
          const button = "btn-ghost h-11 w-full px-1 py-0 text-sm";
          return (
            <li key={name} className={`flex flex-col items-center gap-2 rounded-2xl border p-2 text-center ${previewing ? "border-gold-400/60 bg-gold-400/10" : "border-transparent bg-felt-950/35"}`}>
              <span
                aria-hidden
                data-theme={id ?? "felt"}
                className="mt-1 h-12 w-full max-w-24 rounded-full bg-[radial-gradient(ellipse_at_center,var(--color-felt-600),var(--color-felt-950))] ring-2 ring-gold-500/50"
              />
              <span className="text-sm font-bold">{name}</span>
              {active === id ? (
                <span className="flex h-11 items-center text-sm font-bold text-win">{t("themeInUse")}</span>
              ) : owned ? (
                <button type="button" className={button} aria-label={`${name} ${t("themeUse")}`} onClick={() => use(id)}>
                  {t("themeUse")}
                </button>
              ) : (
                <button
                  type="button"
                  className={button}
                  aria-label={`${name} ${t(previewing ? "themePreviewOff" : "themePreview")}`}
                  disabled={busy}
                  onClick={() => {
                    setMessage("");
                    setPreview(previewing ? null : id);
                  }}
                >
                  {t(previewing ? "themePreviewOff" : "themePreview")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {preview && !boughtTheme(entries, preview) && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {total < COSTS.theme && <span className="tabular text-sm text-white/75">{t("themeShort").replace("{n}", String(COSTS.theme - total))}</span>}
          <button
            type="button"
            className="btn-primary h-11 w-full px-4 py-0 text-sm sm:w-auto"
            aria-label={`${t(`themeName_${preview}`)} ${t("themeBuy").replace("{n}", cost)}`}
            disabled={busy || total < COSTS.theme}
            onClick={() => void buy(preview)}
          >
            {t(`themeName_${preview}`)} · {t("themeBuy").replace("{n}", cost)}
          </button>
        </div>
      )}
      {message && (
        <p role="alert" className="text-sm font-bold text-red-100">
          {message}
        </p>
      )}
      <p className="text-[13px] leading-snug text-white/70">{t("themeNoRefund")}</p>
    </section>
  );
}
