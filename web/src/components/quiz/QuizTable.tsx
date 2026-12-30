"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { usePauseWhile } from "@/lib/drillPause";
import { prettyCard } from "@/poker/core/cards";
import type { QuizCards } from "@/dealing/quiz/spread";
import { seatLabel } from "../PotBreakdown";
import type { TileState } from "../Table";
import { leaveTable, tableNow, takeTable } from "./keeper";
import type { Box, Boxes, QuizScene } from "./quizScene";

const FRAME: Record<TileState, string> = {
  idle: "border-transparent enabled:hover:border-gold-400/50",
  picked: "border-gold-300 shadow-[0_0_18px_rgb(233_185_73/0.55)]",
  low: "border-low shadow-[0_0_18px_rgb(124_199_255/0.55)]",
  correct: "border-win shadow-[0_0_18px_rgb(52_211_153/0.55)]",
  wrong: "border-lose animate-shake",
  answer: "border-gold-400 border-dashed",
};
const NAME: Record<TileState, string> = {
  idle: "bg-black/70 text-white",
  picked: "bg-gold-400 text-felt-950",
  low: "bg-low text-felt-950",
  correct: "bg-win text-felt-950",
  wrong: "bg-lose text-white",
  answer: "bg-gold-400 text-felt-950",
};

/** Room above the cards for the player's name, and around them for the frame (px). */
const HEAD = 21;
const EDGE = 3;
const place = (b: Box | undefined, head: number) => (b ? { left: b.left - EDGE, top: b.top - head, width: b.width + EDGE * 2, height: b.height + head + EDGE } : { visibility: "hidden" as const });

export interface QuizSeat {
  state: TileState;
  /** Beside the name. */
  badge?: ReactNode;
  /** Over the lower part of the cards. */
  caption?: ReactNode;
}

const Cards = ({ codes }: { codes: readonly string[] }) => codes.map((c) => <span key={c} role="img" aria-label={prettyCard(c)} />);

/** The cards of a question on the 3D table. Over each hand lies a button, for the finger, the keyboard and the screen reader. */
export function QuizTable({ cards, seats, lifted, lit, titles, note, asking, onSeat, className = "" }: { cards: QuizCards; seats: readonly QuizSeat[]; lifted: readonly number[]; lit: readonly string[] | null; titles: readonly string[]; note?: ReactNode; /** Tapping a seat answers the question. */ asking: boolean; onSeat?: (seat: number) => void; className?: string }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const table = useRef<QuizScene | null>(null);
  const [boxes, setBoxes] = useState<Boxes | null>(null);
  const [failed, setFailed] = useState(false);
  // The clock waits for the first table.
  usePauseWhile(!boxes && !failed);

  const mark = useEffectEvent(() => table.current?.mark(lifted, lit));
  const enter = useEffectEvent((scene: QuizScene) => {
    table.current = scene;
    scene.enter(box.current!, setBoxes);
    scene.show(cards);
    scene.mark(lifted, lit);
  });
  useLayoutEffect(() => {
    let gone = false;
    const now = tableNow(cards.stud);
    if (now) enter(now);
    else
      takeTable(cards.stud)
        .then((scene) => !gone && enter(scene))
        .catch((e: unknown) => {
          console.error("3D table failed to start:", e);
          if (!gone) setFailed(true);
        });
    return () => {
      gone = true;
      if (table.current) leaveTable(table.current);
      table.current = null;
    };
  }, [cards.stud]);
  useEffect(() => mark(), [lifted, lit]);

  return (
    <div ref={box} data-table3d={boxes ? "ready" : "loading"} className={`relative isolate overflow-hidden rounded-2xl bg-[#0a0605] ${className}`}>
      {failed && <p role="alert" className="absolute inset-x-4 top-1/2 text-center font-bold text-white">{t("dealNo3d")}</p>}
      {note && <p className="pointer-events-none absolute right-2 top-1.5 z-10 rounded-md bg-black/55 px-1.5 text-[11px] font-semibold text-white/80">{note}</p>}
      {cards.boards.map((b, i) => (
        <section key={b.join()} aria-label={titles[i]} className="pointer-events-none absolute" style={place(boxes?.boards[i], 0)}>
          <Cards codes={b} />
          {cards.boards.length > 1 && <span className="absolute left-0 top-0 rounded-md bg-black/75 px-1.5 text-xs font-extrabold text-gold-200">{titles[i]}</span>}
        </section>
      ))}
      {seats.map((s, seat) => (
        <button
          key={seat}
          type="button"
          disabled={!onSeat}
          onClick={() => onSeat?.(seat)}
          aria-pressed={onSeat ? s.state === "picked" || s.state === "low" : undefined}
          data-tap={(asking && s.state === "idle") || undefined}
          className={`absolute flex flex-col items-center [container-type:size] justify-between rounded-xl border-2 transition-[border-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-gold-300 disabled:cursor-default ${FRAME[s.state]}`}
          style={place(boxes?.hands[seat], HEAD)}
        >
          <span className="flex h-5 items-center gap-1 whitespace-nowrap">
            <span className={`rounded-md px-1.5 text-[13px] font-extrabold leading-[1.35] ${NAME[s.state]}`}>{seatLabel(t, seat)}</span>
            {s.badge}
          </span>
          <Cards codes={cards.hands[seat]} />
          {/* Smaller over narrow hands (six in a row on a phone held sideways), so that a line stays a line. */}
          {s.caption && <span className="w-full break-keep rounded-b-lg bg-black/80 px-1 py-0.5 text-center text-[clamp(9px,9.2cqw,12px)] font-semibold leading-tight text-white">{s.caption}</span>}
        </button>
      ))}
    </div>
  );
}
