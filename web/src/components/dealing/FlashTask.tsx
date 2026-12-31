"use client";

import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import type { DealAction, DealState } from "@/dealing/deal";
import { DeskPanel } from "./DeskPanel";

/** Long enough to see the card land face up. */
const WAIT_MS = 450;

/** Whose card turned over last. */
export const flashedSeat = (s: DealState) => s.hands.findIndex((h) => h.includes(s.exposed.at(-1)!));

/** A card turned over on the deal: is it a misdeal? */
export function FlashTask({ s, act }: { s: DealState; act: (a: DealAction) => void }) {
  const { t } = useI18n();
  const title = fill(t("flashTitle"), { n: flashedSeat(s) + 1 });
  return (
    <DeskPanel title={title} strip wait={WAIT_MS}>
      <p aria-live="polite" className="mb-2 break-keep text-balance text-center text-[15px] font-bold flat:sr-only">
        {title}
      </p>
      <div className="grid gap-2 flat:grid-cols-2 flat:gap-1.5">
        {[true, false].map((misdeal) => (
          <button key={String(misdeal)} type="button" className="btn-ghost min-h-12 break-keep px-2" onClick={() => act({ type: "flash", misdeal })}>
            {t(misdeal ? "flashMisdeal" : "flashGoOn")}
          </button>
        ))}
      </div>
    </DeskPanel>
  );
}
