"use client";

import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import type { DealState } from "@/dealing/deal";
import { CardRow, PlayingCard, rowUnits } from "../PlayingCard";

/** Two hands side by side fit a 360 px phone. */
const HAND_W = 148;

/** The shown hands with the board under them, big enough to read. Who wins is for the dealer to see. */
export function HandsView({ s, onClose }: { s: DealState; onClose: () => void }) {
  const { t } = useI18n();
  const cards = s.spec.holeCards;
  const overlap = cards > 2 ? 0.45 : 0.1;
  const width = Math.min(60, Math.floor(HAND_W / rowUnits(cards, overlap)));
  const seats = s.shown.flatMap((on, seat) => (on ? [seat] : []));
  return (
    // Over the table, so that no chips are moved behind it.
    <div className="absolute inset-0 bg-black/45">
      <section aria-label={t("dealHands")} className="absolute inset-x-2 bottom-[4.25rem] top-[4.25rem] mx-auto flex max-w-2xl animate-fade-up flex-col overflow-hidden rounded-2xl border border-white/15 bg-felt-950 shadow-2xl flat:bottom-1 flat:top-13">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
          <div className="m-auto flex flex-col items-center gap-5">
            <ul className="isolate flex flex-wrap items-start justify-center gap-x-3 gap-y-4 flat:gap-x-2">
              {seats.map((seat) => (
                <li key={seat} data-hand={seat} className="flex flex-col items-center gap-1.5" style={{ width: HAND_W }}>
                  <span className="text-sm font-bold">{fill(t("dealSeat"), { n: seat + 1 })}</span>
                  <CardRow cards={[...s.hands[seat]]} width={width} overlap={overlap} />
                </li>
              ))}
            </ul>
            {/* Many hands scroll behind the board. */}
            <div role="group" aria-label={t("dealBoard")} className="sticky bottom-0 flex w-full justify-center gap-1.5 bg-felt-950 pt-1">
              {s.board.map((c) => (
                <PlayingCard key={c} code={c} width={56} />
              ))}
              {s.board.length === 0 && <p className="text-sm text-white/75">{t("dealNoBoard")}</p>}
            </div>
          </div>
        </div>
        <div className="px-3 pb-3 pt-2 flat:absolute flat:bottom-0 flat:left-0">
          <button type="button" autoFocus className="btn-primary w-full" onClick={onClose}>
            {t("dealToTable")}
          </button>
        </div>
      </section>
    </div>
  );
}
