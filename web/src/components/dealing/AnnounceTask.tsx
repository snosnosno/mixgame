"use client";

import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { announced, announceOptions } from "@/dealing/announce";
import type { Lay } from "@/dealing/betLay";
import type { DealAction, DealState } from "@/dealing/deal";
import { formatAmount } from "../NumPad";
import { DeskPanel } from "./DeskPanel";
import { bareAction } from "./TableLabels";

/** Long enough to see the chips come down. */
const WAIT_MS = 500;

/** A bet or raise is out: the dealer reads the chips and says what it comes to. */
export function AnnounceTask({ s, lay, onLay, act, pass }: { s: DealState; lay: Lay; onLay: (what: "cut" | "spread") => void; act: (a: DealAction) => void; pass: () => void }) {
  const { t } = useI18n();
  const { seat, kind } = announced(s);
  const what = t(bareAction(kind));
  const title = fill(t("announceTitle"), { n: seat + 1, what });
  return (
    <DeskPanel title={title} pad wait={WAIT_MS}>
      <p aria-live="polite" className="mb-2 break-keep text-center text-[15px] font-bold">
        {title}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {announceOptions(s).map((amount) => (
          <button key={amount} type="button" className="btn-ghost tabular min-h-12 px-2" onClick={() => act({ type: "announce", seat, amount })}>
            {what} {formatAmount(amount)}
          </button>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-3 gap-1">
        {([["spread", lay.far > 0], ["cut", lay.cut]] as const).map(([what, on]) => (
          <button key={what} type="button" aria-pressed={on} className={`min-h-11 rounded-xl px-1 text-sm font-semibold ${on ? "bg-gold-400/20 text-gold-300" : "text-white/85 hover:text-white"}`} onClick={() => onLay(what)}>
            {t(what === "spread" ? "announceSpread" : "announceCut")}
          </button>
        ))}
        <button type="button" className="min-h-11 rounded-xl px-1 text-sm font-semibold text-white/75 hover:text-white" onClick={pass}>
          {t("announcePass")}
        </button>
      </div>
    </DeskPanel>
  );
}
