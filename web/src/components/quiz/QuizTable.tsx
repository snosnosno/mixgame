"use client";

import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { playSound } from "@/lib/sound";
import { useI18n } from "@/i18n/useI18n";
import { usePauseWhile } from "@/lib/drillPause";
import { prettyCard } from "@/poker/core/cards";
import { DOWN, type QuizCards } from "@/dealing/quiz/spread";
import { formatAmount } from "../NumPad";
import { seatLabel } from "../PotBreakdown";
import type { TileState } from "../Table";
import { usePress } from "./usePress";
import type { Held } from "./chipFlock";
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
  /** Its name, when it is not just a number. */
  name?: string;
  /** This seat cannot be picked, though others can. */
  off?: boolean;
  /** The question is about this seat. */
  target?: boolean;
  /** Can be picked together with others: whether this one is in. */
  picked?: boolean;
  /** Money in front of it, read out. */
  chips?: number;
  /** Chips can be dropped here (its `data-drop`), and they hang over it now. */
  drop?: string;
  hot?: boolean;
}
/** Chips in the hand over the table (px of the page). */
export type HoldFn = (held: Held | null, x?: number, y?: number) => void;
/** What is written at the piles in the middle of a round table. */
export type PileNotes = Partial<Record<"stub" | "burns" | "muck" | "pot", ReactNode>>;

/** Round the table a hand is small: its button is at least this big (px), and its name and action lie over the cards. */
const FINGER = 46;
/** A name with a line under it reaches this far down from the middle of the cards (px). */
const NAMED = 17;
const PILE = "w-max whitespace-nowrap rounded-md bg-black/75 px-1.5 text-xs font-extrabold leading-[1.4] text-white";
const grown = (b: Box | undefined) => {
  if (!b) return { visibility: "hidden" as const };
  const [width, height] = [Math.max(b.width, FINGER), Math.max(b.height, FINGER)];
  return { left: b.left - (width - b.width) / 2, top: b.top - (height - b.height) / 2, width, height };
};

const Cards = ({ codes }: { codes: readonly string[] }) => codes.filter((c) => c !== DOWN).map((c) => <span key={c} role="img" aria-label={prettyCard(c)} />);

const WHERE = {
  /** Open cards are to be read: nothing lies on them. */
  clear: "left-1/2 -translate-x-1/2 items-center bottom-[calc(100%-0.05rem)]",
  above: "left-1/2 -translate-x-1/2 items-center bottom-[calc(100%-0.6rem)]",
  below: "left-1/2 -translate-x-1/2 items-center top-[calc(100%-0.6rem)]",
  left: "-left-1 top-1/2 -translate-y-1/2 items-start",
  right: "-right-1 top-1/2 -translate-y-1/2 items-end",
};
/** A seat's name and action. Round the table they stand together at the cards; else the one is above and the other over the cards. */
const SeatText = ({ where, out, children }: { where: keyof typeof WHERE | null; /** Off the chips beside it. */ out?: boolean; children: ReactNode }) =>
  where ? <span className={`absolute z-10 flex flex-col ${WHERE[where]} ${out && where === "left" ? "-ml-5" : out && where === "right" ? "-mr-5" : ""}`}>{children}</span> : children;

/** The cards of a question on the 3D table. Over each hand lies a button, for the finger, the keyboard and the screen reader. */
export function QuizTable({ cards, seats, lifted, lit, titles, note, piles = {}, asking, onSeat, onReady, over, hold, className = "" }: { cards: QuizCards; seats: readonly QuizSeat[]; lifted: readonly number[]; lit: readonly string[] | null; titles: readonly string[]; note?: ReactNode; piles?: PileNotes; /** Tapping a seat answers the question. */ asking: boolean; onSeat?: (seat: number) => void; /** The table has come up. */ onReady?: () => void; /** What lies over the chips, at their places. */ over?: (areas: Boxes["areas"]) => ReactNode; hold?: Ref<HoldFn>; className?: string }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const table = useRef<QuizScene | null>(null);
  const [boxes, setBoxes] = useState<Boxes | null>(null);
  const [failed, setFailed] = useState(false);
  // The clock waits for the first table.
  usePauseWhile(!boxes && !failed);
  const up = !!boxes || failed;
  const ready = useEffectEvent(() => onReady?.());
  useEffect(() => {
    if (up) ready();
  }, [up]);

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
  // Before the marks: they are for these cards.
  const show = useEffectEvent(() => table.current?.show(cards));
  useEffect(() => show(), [cards]);
  useEffect(() => mark(), [lifted, lit]);
  useImperativeHandle(hold, (): HoldFn => (held, x, y) => table.current?.hold(held, x, y), []);
  const press = usePress((seat) => onSeat?.(seat));
  // Chips hitting the felt: whenever the bets on the table grow (not for those already there).
  const bets = cards.round?.bets;
  const total = bets?.reduce((a, b) => a + b, 0) ?? 0;
  const heard = useRef(total);
  useEffect(() => {
    if (total > heard.current) playSound("chip");
    heard.current = total;
  }, [total]);
  const round = !!cards.round || !!cards.potCut;
  const middle = boxes?.middle;
  const pot = boxes?.areas.pot;

  return (
    <div ref={box} data-table3d={boxes ? "ready" : "loading"} className={`relative isolate overflow-hidden rounded-2xl bg-[#0a0605] ${className}`}>
      {failed && <p role="alert" className="absolute inset-x-4 top-1/2 text-center font-bold text-white">{t("dealNo3d")}</p>}
      {(note || piles.pot) && round ? (
        <div className="pointer-events-none absolute z-10 w-max -translate-x-1/2 -translate-y-1/2 whitespace-nowrap" style={middle ? { left: middle.left, top: middle.top } : { visibility: "hidden" }}>
          {note && <div data-note className="text-center text-[13px] font-extrabold leading-tight text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.9)]">{note}</div>}
          {/* Left of the pot, and of the blinds however wide they are written (100% is their width). */}
          {pot && middle && piles.pot && (
            <p data-pile className={`absolute -translate-y-1/2 ${PILE}`} style={{ right: `calc(max(100%, 50% + ${middle.left - pot.left - pot.width / 2}px) + 4px)`, top: `calc(50% + ${pot.top + pot.height + 9 - middle.top}px)` }}>{piles.pot}</p>
          )}
        </div>
      ) : note && (
        <p className="pointer-events-none absolute right-2 top-1.5 z-10 rounded-md bg-black/55 px-1.5 text-[11px] font-semibold text-white/80">{note}</p>
      )}
      {(["stub", "burns", "muck"] as const).map((k) => {
        const b = boxes?.[k];
        return b && piles[k] && (
          <p key={k} data-pile className={`pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 ${PILE}`} style={{ left: b.left + b.width / 2, top: k === "stub" ? b.top + b.height + 9 : b.top + b.height / 2 }}>{piles[k]}</p>
        );
      })}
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
          disabled={!onSeat || s.off}
          {...press(seat, !!onSeat && !s.off)}
          data-seat
          // Seats called by number; those called by position (SB, BTN …) have none.
          data-key={!s.name || cards.stud ? seat + 1 : undefined}
          data-drop={s.drop}
          aria-current={s.target || undefined}
          aria-pressed={s.picked ?? (onSeat ? s.state === "picked" || s.state === "low" : undefined)}
          data-tap={(asking && !s.off && s.state === "idle") || undefined}
          className={`absolute flex flex-col items-center ${round ? "justify-center" : "[container-type:size] justify-between"} rounded-xl border-2 transition-[border-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-gold-300 disabled:cursor-default ${s.hot ? "border-gold-200 bg-gold-400/30 ring-4 ring-gold-400/60" : FRAME[s.state]}`}
          style={round ? grown(boxes?.hands[seat]) : place(boxes?.hands[seat], HEAD)}
        >
          <SeatText where={round ? (cards.stud ? "clear" : (boxes?.names?.[seat] ?? "above")) : null} out={!!cards.potCut}>
          <span className={`flex items-center gap-1 whitespace-nowrap ${round ? "" : "h-5"} ${(cards.potCut ? !s.off : cards.hands[seat]) ? "" : "opacity-60"}`}>
            <span className={`rounded-md px-1.5 text-[13px] font-extrabold leading-[1.35] ${NAME[s.state]}`}>{s.name ?? seatLabel(t, seat)}</span>
            {s.badge}
          </span>
          <Cards codes={cards.hands[seat] ?? []} />
          {/* Smaller over narrow hands (six in a row on a phone held sideways), so that a line stays a line. */}
          {s.caption && <span className={round ? "w-max whitespace-nowrap rounded-md bg-black/80 px-1.5 text-center text-xs font-bold leading-[1.3] text-white" : "w-full break-keep rounded-b-lg bg-black/80 px-1 py-0.5 text-center text-[clamp(9px,9.2cqw,12px)] font-semibold leading-tight text-white"}>{s.caption}</span>}
          </SeatText>
          {(s.chips ?? bets?.[seat] ?? 0) > 0 && <span className="sr-only">{t("seatChipsSr").replace("{n}", formatAmount(s.chips ?? bets![seat]))}</span>}
        </button>
      ))}
      {bets?.map((n, seat) => {
        const b = boxes?.areas[`bet:${seat}`];
        // Beside a seat at the side of the table, away from its name, unless the board lies there.
        const side = cards.stud || cards.boards.length > 0 ? undefined : boxes?.names?.[seat];
        // Not over what the seat did, which is written on its cards.
        const seatBox = boxes?.names?.[seat] === "left" || boxes?.names?.[seat] === "right" ? boxes.hands[seat] : undefined;
        const top = b && Math.max(b.top + b.height - 3, seats[seat].caption && seatBox ? seatBox.top + seatBox.height / 2 + NAMED : 0);
        return b && n > 0 && (
          <span key={seat} data-bet aria-hidden className={`tabular pointer-events-none absolute z-[11] whitespace-nowrap rounded-full bg-black/75 px-1.5 text-[11.5px] font-extrabold leading-4 text-gold-200 ${side === "left" ? "-translate-x-2.5" : side === "right" ? "-translate-x-[calc(100%-0.625rem)]" : "-translate-x-1/2"} ${cards.round?.dim?.includes(seat) ? "opacity-40" : ""}`} style={{ left: b.left + b.width / 2, top }}>
            {formatAmount(n)}
          </span>
        );
      })}
      {boxes && over?.(boxes.areas)}
    </div>
  );
}
