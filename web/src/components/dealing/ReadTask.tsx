"use client";

import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import { halfName } from "@/dealing/cut";
import type { DealAction, DealState } from "@/dealing/deal";
import { calledIn, nameOf, readings, readOptions } from "@/dealing/reading";
import { DeskPanel } from "./DeskPanel";

/** The last hand is seen turning over first. */
const WAIT_MS = 500;

/** Which of the best hands is asked for: "Top board: ", "High: "; nothing when there is only one. */
export function readWhich(s: DealState, t: (key: MessageKey) => string): string {
  const { half, board } = readings(s)[s.reads];
  const which = [...(board ? [t(board === 1 ? "dealTop" : "dealBottom")] : []), ...(half ? [t(halfName(s.spec, half))] : [])].join(" · ");
  return which && `${which}: `;
}

/** The hands are open: the dealer reads them and says what the best one is called. */
export function ReadTask({ s, act, pass }: { s: DealState; act: (a: DealAction) => void; pass: () => void }) {
  const { t, lang } = useI18n();
  const title = fill(t("readTitle"), { a: readWhich(s, t) });
  return (
    <DeskPanel title={title} strip wait={WAIT_MS}>
      <p aria-live="polite" className="mb-2 break-keep text-center text-[15px] font-bold flat:sr-only">
        {title}
      </p>
      <div className="grid grid-cols-2 gap-2 flat:grid-cols-5 flat:gap-1.5">
        {readOptions(s).map((c) => (
          <button key={nameOf(c)} type="button" className="btn-ghost min-h-12 break-keep px-2 text-balance leading-tight" onClick={() => act({ type: "read", name: nameOf(c) })}>
            {calledIn(c, lang, t("readNoLow"))}
          </button>
        ))}
        <button type="button" className="col-span-2 -mt-0.5 min-h-11 rounded-xl px-1 flat:col-span-1 flat:mt-0 text-sm font-semibold text-white/75 hover:text-white" onClick={pass}>
          {t("announcePass")}
        </button>
      </div>
    </DeskPanel>
  );
}
