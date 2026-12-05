"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import { formatAmount } from "@/poker/betting/potLimit";

const MAX_DIGITS = 7;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"] as const;

/** Digits after pressing `key` (no leading zeros, at most MAX_DIGITS). */
function applyKey(current: string, key: string): string {
  if (key === "⌫") return current.slice(0, -1);
  const next = (current + key).replace(/^0+/, "");
  return next.length <= MAX_DIGITS ? next : current;
}

/**
 * Bottom number pad for amounts (S7): big keys for thumbs, and the keyboard works too
 * (digits, Backspace, Escape to clear, Enter to submit). `value` holds digits only.
 */
export function NumPad({ value, onChange, onSubmit, label }: { value: string; onChange: (v: string) => void; onSubmit: () => void; label: string }) {
  const { t } = useI18n();
  const latest = useRef({ value, onChange, onSubmit });
  useEffect(() => {
    latest.current = { value, onChange, onSubmit };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // A focused button (keypad key, "clear", submit) keeps its own Enter / Space activation.
      if ((e.key === "Enter" || e.key === " ") && e.target instanceof HTMLElement && e.target.closest("button, a, input, select, textarea")) return;
      const { value: v, onChange: change, onSubmit: submit } = latest.current;
      if (/^\d$/.test(e.key)) change(applyKey(v, e.key));
      else if (e.key === "Backspace") change(applyKey(v, "⌫"));
      else if (e.key === "Escape") change("");
      else if (e.key === "Enter") submit();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="panel mx-auto w-full max-w-sm space-y-2 p-3">
      <output aria-label={label} aria-live="polite" className="tabular block min-h-12 rounded-xl bg-felt-950/50 px-3 py-2 text-right text-3xl font-extrabold text-gold-300">
        {value ? formatAmount(Number(value)) : <span className="text-white/25">0</span>}
      </output>
      <div className="grid grid-cols-3 gap-1.5">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onChange(applyKey(value, k))}
            aria-label={k === "⌫" ? t("numpadBackspace") : undefined}
            className="tabular min-h-12 rounded-xl border border-white/[0.07] bg-white/[0.06] text-xl font-bold text-white/90 transition active:scale-95 active:bg-white/15"
          >
            {k}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost min-h-12 flex-1" onClick={() => onChange("")}>
          {t("numpadClear")}
        </button>
        <button type="button" className="btn-primary min-h-12 flex-[2]" disabled={!value} onClick={onSubmit}>
          {t("submit")}
        </button>
      </div>
    </div>
  );
}
