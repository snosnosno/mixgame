"use client";

import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import type { Lay } from "@/dealing/betLay";
import type { DealAction, DealState } from "@/dealing/deal";
import { ruleOptions, spoken } from "@/dealing/surprise";
import { formatAmount } from "../NumPad";
import { DeskPanel } from "./DeskPanel";
import { LayButtons } from "./LayButtons";

/** Long enough to see the chips come down. */
const WAIT_MS = 500;

/** A player did not keep to the rules: the dealer says what it counts as. */
export function SurpriseTask({ s, lay, onLay, act }: { s: DealState; lay: Lay; onLay: (what: "cut" | "spread") => void; act: (a: DealAction) => void }) {
  const { t } = useI18n();
  const seat = s.turn!;
  const early = spoken(s);
  const what = early ? t(early.said === "check" ? "nlCheck" : "nlCall") : "";
  const title = fill(t(early ? "earlyTitle" : "ruleTitle"), { n: seat + 1, what });
  return (
    <DeskPanel title={title} strip wait={WAIT_MS}>
      <p aria-live="polite" className="mb-2 break-keep text-balance text-center text-[15px] font-bold flat:sr-only">
        {title}
      </p>
      <div className={`grid gap-2 flat:gap-1.5 ${early ? "flat:grid-cols-2" : "grid-cols-3 flat:grid-cols-5"}`}>
        {early
          ? [true, false].map((stands) => (
              <button key={String(stands)} type="button" className="btn-ghost min-h-12 break-keep px-2" onClick={() => act({ type: "early", seat, stands })}>
                {fill(t(stands ? "earlyStands" : "earlyFree"), { what })}
              </button>
            ))
          : ruleOptions(s).map(({ as, to }) => (
              <button key={`${as}${to}`} type="button" className="btn-ghost tabular min-h-12 px-1" onClick={() => act({ type: "rule", seat, as, to })}>
                {t(as === "call" ? "nlCall" : "dealBare_raise")} {formatAmount(to)}
              </button>
            ))}
        {!early && (
          <div className="col-span-3 -mt-0.5 grid grid-cols-2 gap-1 flat:col-span-2 flat:mt-0">
            <LayButtons lay={lay} onLay={onLay} />
          </div>
        )}
      </div>
    </DeskPanel>
  );
}
