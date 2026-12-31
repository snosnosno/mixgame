"use client";

import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { announced, announceOptions } from "@/dealing/announce";
import type { DealAction, DealState } from "@/dealing/deal";
import { formatAmount } from "../NumPad";
import { DeskPanel } from "./DeskPanel";
import { bareAction } from "./TableLabels";

/** Long enough to see the chips come down. */
const WAIT_MS = 500;

/** A bet or raise is out: the dealer reads the chips and says what it comes to. */
export function AnnounceTask({ s, act, pass }: { s: DealState; act: (a: DealAction) => void; pass: () => void }) {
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
      <button type="button" className="mt-1.5 min-h-11 w-full rounded-xl text-sm font-semibold text-white/75 hover:text-white" onClick={pass}>
        {t("announcePass")}
      </button>
    </DeskPanel>
  );
}
