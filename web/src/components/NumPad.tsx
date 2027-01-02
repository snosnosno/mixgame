"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Dock } from "./Dock";
import { useI18n } from "@/i18n/useI18n";

/** Longest amount the pad accepts (digits). */
const MAX_DIGITS = 9;

export const formatAmount = (n: number) => n.toLocaleString("en-US");

/**
 * S7: number keypad pinned to the thumb zone, so the system keyboard never covers the table.
 * Digits, 00 / 000, backspace and submit; a hardware keyboard works too (digits, Backspace, Enter).
 */
export function NumPad({
  value,
  onChange,
  onSubmit,
  label,
  disabled,
  compact,
  top,
  beside,
  hideDisplay,
  submitLabel,
  pinned = true,
  inline,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  /** What is being entered, read out with the amount. */
  label: string;
  disabled?: boolean;
  /** Phones: 44 px keys instead of 52 px, for screens that need more room above the pad. */
  compact?: boolean;
  /** Shown inside the pinned pad, above the amount: the question and any answer that is not a number. */
  top?: ReactNode;
  /** Shares the line with the amount: an answer that is not a number, without making the pad taller. */
  beside?: ReactNode;
  /** The amount is already shown on the page (e.g. the row being filled), so no display line. */
  hideDisplay?: boolean;
  /** Words on the submit key (default "submit"). */
  submitLabel?: string;
  /** false: the keys sit in the page (long forms above them) and only the submit key stays at the bottom. */
  pinned?: boolean;
  /** All keys in the page, the submit key among them: the caller keeps them in reach. */
  inline?: boolean;
}) {
  const { t } = useI18n();
  const padRef = useRef<HTMLDivElement>(null);
  const push = (digits: string) => {
    // No leading zeros: an amount never starts with 0.
    if (disabled || (value === "" && digits.startsWith("0"))) return;
    const next = value + digits;
    if (next.length <= MAX_DIGITS) onChange(next);
  };
  const back = () => !disabled && onChange(value.slice(0, -1));
  const submit = () => !disabled && value !== "" && onSubmit();

  // Before the pad is painted: a key pressed as soon as it shows is not lost.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Leave keys to other focused controls outside the pad. Digits and Backspace mean nothing to a button, so after
      // tapping a seat the amount can be typed right away (and Enter then submits, not taps it again).
      const target = e.target as HTMLElement | null;
      if (target && target !== document.body && !padRef.current?.contains(target)) {
        const amountKey = /^\d$|^Backspace$/.test(e.key);
        if (target.closest(amountKey ? "input, select, textarea" : "button, a, input, select, textarea")) return;
        if (amountKey) target.blur();
      }
      if (/^\d$/.test(e.key)) push(e.key);
      else if (e.key === "Backspace") back();
      else if (e.key === "Enter") submit();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const key = `tabular flex ${compact ? "h-11 sm:h-13" : "h-13"} [@media(max-height:760px)]:h-10 [@media(max-height:620px)]:h-9! items-center justify-center rounded-xl text-xl font-bold transition active:scale-95 disabled:opacity-40`;
  const digit = `${key} bg-white/[0.07] hover:bg-white/[0.14]`;
  const amount = value === "" ? "" : formatAmount(Number(value));

  const submitKey = (
    <button type="button" className={`${key} btn-primary col-span-3 text-lg ${pinned ? "" : "w-full"}`} disabled={disabled || value === ""} onClick={submit}>
      {submitLabel ?? t("submit")}
    </button>
  );
  const pad = (
    <>
      {top}
      <div hidden={hideDisplay} className="mb-2.5 flex items-center gap-1.5 [@media(max-height:760px)]:mb-2">
        {beside}
        <output aria-live="polite" aria-label={label} className={`flex min-w-0 flex-1 ${compact ? "h-10 sm:h-12" : "h-12"} items-center [@media(max-height:760px)]:h-10 flat:h-9! justify-end rounded-xl bg-felt-950/60 px-4`}>
          <span className={`tabular text-2xl font-extrabold ${amount ? "text-gold-200" : "text-white/45"}`}>{amount || "0"}</span>
        </output>
      </div>
      <div className="grid grid-cols-4 gap-1.5 [@media(max-height:760px)]:gap-1">
        {["1", "2", "3"].map((d) => (
          <button key={d} type="button" className={digit} disabled={disabled} onClick={() => push(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={digit} disabled={disabled} onClick={back} aria-label={t("deleteDigit")}>
          ⌫
        </button>
        {["4", "5", "6", "00"].map((d) => (
          <button key={d} type="button" className={digit} disabled={disabled} onClick={() => push(d)}>
            {d}
          </button>
        ))}
        {["7", "8", "9", "000"].map((d) => (
          <button key={d} type="button" className={digit} disabled={disabled} onClick={() => push(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={`${digit} ${pinned ? "" : "col-span-4"}`} disabled={disabled} onClick={() => push("0")}>
          0
        </button>
        {pinned && submitKey}
      </div>
    </>
  );
  if (inline) return <div ref={padRef}>{pad}</div>;
  if (pinned)
    return (
      <Dock ref={padRef} tall className="[@media(max-height:760px)]:pt-2">
        {pad}
      </Dock>
    );
  return (
    <>
      <div ref={padRef} className="mt-3">
        {pad}
      </div>
      <Dock>{submitKey}</Dock>
    </>
  );
}
