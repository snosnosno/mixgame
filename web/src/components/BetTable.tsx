"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { playSound } from "@/lib/sound";
import { BetChips } from "./Chips";
import { placeBets, type BetSpot, type Box } from "./placeBets";
import { formatAmount } from "./NumPad";
import { useI18n } from "@/i18n/useI18n";

export interface BetTableSeat {
  position: string;
  /** Chips in front of the seat. */
  bet: number;
  folded?: boolean;
  allIn?: boolean;
  /** The seat's chips stand back (they are not part of what the question is about now). */
  dimBet?: boolean;
  /** Seats picked on and off (several at once), folded ones too: whether this one is in. */
  picked?: boolean;
  /** This seat cannot be tapped, though others can. */
  off?: boolean;
  /** Chips can be dropped on this seat: its target id (data-drop), and whether they hover over it. */
  drop?: string;
  hot?: boolean;
  /** Short text under the position, e.g. the seat's last action. */
  status?: ReactNode;
  /** Cards in front of the seat (stud: the face-up cards), between the position and the status. */
  cards?: ReactNode;
  /** "turn": acts next; "target": the seat the question is about; correct / wrong / answer: a picked seat after answering. */
  mark?: "turn" | "target" | "correct" | "wrong" | "answer";
}

/** Seat track: an oval round the felt, in % of the table box (centre 50/50). */
const RX = 41;
const RY = 40;
const SAMPLES = 720;

/**
 * Where the seats sit: the dealer's place at the top, seat 0 on the dealer's left (screen right),
 * then clockwise. Seats are wide and short, so they are spaced evenly in seat sizes rather than in
 * angle: along the bottom (seats side by side) they need a seat width apart, down the sides (one
 * above the other) only a seat height. Equal angles crowd the bottom of a 9-handed table.
 * w, h: a seat's size in % of the table box. Returns where slot k sits (k = 0 is the dealer,
 * seat i is slot i + 1; fractions in between) and r pulls it toward the centre.
 */
export function seatTrack(n: number, w: number, h: number) {
  const xs: number[] = [];
  const ys: number[] = [];
  const len: number[] = [0];
  for (let k = 0; k <= SAMPLES; k++) {
    const a = ((-90 + (360 * k) / SAMPLES) * Math.PI) / 180;
    xs.push(50 + RX * Math.cos(a));
    ys.push(50 + RY * Math.sin(a));
    if (k > 0) len.push(len[k - 1] + Math.hypot((xs[k] - xs[k - 1]) / w, (ys[k] - ys[k - 1]) / h));
  }
  const total = len[SAMPLES];
  return (slot: number, r = 1) => {
    const target = (((slot / (n + 1)) % 1) + 1) % 1 * total;
    let lo = 0;
    let hi = SAMPLES;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (len[mid] <= target) lo = mid;
      else hi = mid;
    }
    const f = (target - len[lo]) / (len[hi] - len[lo] || 1);
    const x = xs[lo] + (xs[hi] - xs[lo]) * f;
    const y = ys[lo] + (ys[hi] - ys[lo]) * f;
    return { left: `${50 + (x - 50) * r}%`, top: `${50 + (y - 50) * r}%` };
  };
}

/** What is on the table, measured in px of the table box: the text of the seats and the middle varies. */
interface Layout {
  w: number;
  h: number;
  /** The largest seat, in % of the box. */
  seat: { w: number; h: number };
  seats: Box[];
  /** The text and cards in the middle, and the dealer's sign. */
  ink: Box[];
}

/** Text and pictures, not the boxes that lay them out. */
const isInk = (e: Element) => e.matches("img, svg, [role=img]") || [...e.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent?.trim());

function useLayout(box: React.RefObject<HTMLElement | null>, middle: React.RefObject<HTMLElement | null>) {
  const [layout, setLayout] = useState<Layout | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      // left/top place a seat by its centre.
      const seats = [...el.querySelectorAll<HTMLElement>("[data-seat]")].map((s) => ({ x: s.offsetLeft, y: s.offsetTop, w: s.offsetWidth, h: s.offsetHeight }));
      const o = el.getBoundingClientRect();
      const ink = [...(middle.current?.querySelectorAll("*") ?? []), ...el.querySelectorAll("[data-dealer]")].filter(isInk).map((e) => {
        const r = e.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2 - o.left), y: Math.round(r.top + r.height / 2 - o.top), w: Math.round(r.width), h: Math.round(r.height) };
      }).filter((b) => b.w > 0);
      const seat = { w: (Math.max(...seats.map((s) => s.w)) / w) * 100, h: (Math.max(...seats.map((s) => s.h)) / h) * 100 };
      const next = { w, h, seat, seats, ink };
      setLayout((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll("[data-seat]").forEach((s) => ro.observe(s));
    return () => ro.disconnect();
  });
  return layout;
}

/** S3 table (dealer's view): seats round an oval felt, each seat's bet in chips in front of it, the button on its seat. */
export function BetTable({
  seats,
  button,
  label,
  dealerLabel,
  center,
  onSeatClick,
  tapOnRelease,
  large,
  gather,
}: {
  seats: BetTableSeat[];
  /** Seat with the dealer button; none in stud. */
  button?: number;
  label: string;
  dealerLabel: string;
  center?: ReactNode;
  /** Makes the seats still in tappable (a seat-picking question). */
  onSeatClick?: (seat: number) => void;
  /** Settle a tap when let go: right after chips were held or dragged, a touch screen sends no click. */
  tapOnRelease?: boolean;
  /** A wider table on larger screens, for a drill with nothing pinned under it (e.g. cards to count). */
  large?: boolean;
  /** The betting is over: the bets slide into the middle. */
  gather?: boolean;
}) {
  const n = seats.length;
  const { t } = useI18n();
  const withCards = seats.some((s) => s.cards);
  const box = useRef<HTMLElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const layout = useLayout(box, middle);
  const size = layout?.seat ?? { w: 24, h: withCards ? 15 : 11 };
  const at = useMemo(() => seatTrack(n, size.w, size.h), [n, size.w, size.h]);
  const buttonAt = button === undefined ? undefined : at(button + 1.42, 0.74);
  const ink = layout?.ink ?? [];
  const avoid = layout && buttonAt ? [...ink, { x: (parseFloat(buttonAt.left) / 100) * layout.w, y: (parseFloat(buttonAt.top) / 100) * layout.h, w: 20, h: 20 }] : ink;
  // Bets already down keep their place while the table keeps its size (placeBets says which may still move).
  const [placed, setPlaced] = useState<{ key: string; frame: string; spots: (BetSpot | null)[] } | null>(null);
  const frame = layout ? `${layout.w}x${layout.h}` : "";
  // The seats are in the key too: one grown by a line (the answer shown) may now cover a bet beside it.
  const key = `${frame}|${JSON.stringify(layout?.seats)}|${seats.map((s) => s.bet).join()}|${JSON.stringify(avoid)}`;
  let spots = placed?.key === key ? placed.spots : null;
  if (layout && !spots) {
    spots = placeBets(layout, seats.map((s) => s.bet), avoid, placed?.frame === frame ? placed.spots : undefined);
    setPlaced({ key, frame, spots });
  }
  const chipsLabel = t("seatChipsSr");
  const press = useRef<{ seat: number; x: number; y: number } | null>(null);
  const tapped = useRef(-Infinity);
  // Chips hitting the felt: whenever the bets on the table grow (not for those already there).
  const total = seats.reduce((s, x) => s + x.bet, 0);
  const heard = useRef(total);
  useEffect(() => {
    if (total > heard.current) playSound("chip");
    heard.current = total;
  }, [total]);
  return (
    <section
      ref={box}
      aria-label={label}
      className={`relative mx-auto [container-type:size] aspect-[20/19] max-h-[41dvh] w-full [@media(max-height:760px)]:max-h-[36dvh] sm:aspect-[16/11] ${
        large ? "max-w-2xl sm:max-h-[50dvh]" : "max-w-lg sm:max-h-[56dvh]"
      }`}
    >
      {/* rail + felt */}
      <div className="absolute inset-[11%_7%] rounded-[50%] bg-gradient-to-b from-[#6b3f1f] via-[#4a2a13] to-[#2e190a] p-[2.5%] shadow-[0_20px_50px_-10px_rgb(0_0_0/0.7),inset_0_2px_0_rgb(255_255_255/0.15)]">
        <div className="h-full w-full rounded-[50%] ring-2 ring-gold-500/50">
          <div ref={middle} className="flex h-full w-full items-center justify-center rounded-[50%] bg-[radial-gradient(ellipse_at_center,var(--color-felt-500),var(--color-felt-700)_70%)] px-[18%] text-center shadow-[inset_0_0_40px_rgb(0_0_0/0.5)]">
            {center}
          </div>
        </div>
      </div>

      {/* the dealer's place */}
      <div data-dealer className="absolute left-1/2 top-[3%] z-20 -translate-x-1/2 rounded-full border border-white/15 bg-ivory px-2.5 py-0.5 text-[10px] font-black tracking-wider text-felt-950 shadow-md">
        {dealerLabel}
      </div>

      {seats.map((s, i) =>
        s.bet > 0 ? (
          <div
            // A new amount is a new pile: it slides out from its seat again.
            key={`bet-${i}-${s.bet}`}
            aria-hidden
            data-bet
            className={`absolute z-[21] -translate-x-1/2 -translate-y-1/2 animate-bet-out transition-all duration-500 ${gather ? "opacity-0" : s.dimBet ? "opacity-30" : ""}`}
            style={{ ...(gather ? { left: "50%", top: "50%" } : spots?.[i] ? { left: `${spots[i].x}px`, top: `${spots[i].y}px` } : at(i + 1, 0.54)), "--seat-left": at(i + 1, 0.85).left, "--seat-top": at(i + 1, 0.85).top } as React.CSSProperties}
          >
            <BetChips amount={s.bet} allIn={s.allIn} row={spots?.[i]?.row} />
          </div>
        ) : null,
      )}

      {button !== undefined && (
        <div
          aria-hidden
          className="absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ivory text-[10px] font-black text-felt-950 shadow-md ring-2 ring-black/10 transition-all"
          style={buttonAt}
        >
          D
        </div>
      )}

      {seats.map((s, i) => {
        const Seat = onSeatClick ? "button" : "div";
        const canTap = onSeatClick !== undefined && !s.off && (!s.folded || s.picked !== undefined);
        return (
          <Seat
            key={s.position}
            data-seat
            data-drop={s.drop}
            data-tap={(canTap && !s.mark && !s.picked) || undefined}
            style={at(i + 1)}
            aria-current={s.mark === "target" ? "true" : undefined}
            {...(onSeatClick
              ? {
                  type: "button" as const,
                  disabled: !canTap,
                  "aria-pressed": s.picked,
                  // A click that follows a tap already settled is the same tap.
                  onClick: (e: ReactMouseEvent) => e.timeStamp - tapped.current > 700 && onSeatClick(i),
                }
              : {})}
            {...(onSeatClick && tapOnRelease
              ? {
                  onPointerDown: (e: ReactPointerEvent) => {
                    press.current = e.button === 0 ? { seat: i, x: e.clientX, y: e.clientY } : null;
                  },
                  onPointerLeave: () => {
                    press.current = null;
                  },
                  onPointerUp: (e: ReactPointerEvent) => {
                    const p = press.current;
                    press.current = null;
                    if (!canTap || p?.seat !== i || Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 8) return;
                    tapped.current = e.timeStamp;
                    onSeatClick(i);
                  },
                }
              : {})}
            className={`absolute z-20 w-[24%] -translate-x-1/2 ${withCards ? "max-w-36" : "max-w-28"} -translate-y-1/2 rounded-xl border-[1.5px] bg-felt-950/90 px-1 py-1 text-center shadow-lift backdrop-blur transition ${
              s.hot
                ? "scale-110 border-gold-200 bg-gold-400/30 ring-4 ring-gold-400/60"
                : s.mark === "target" || s.mark === "answer" || s.picked
                ? "border-gold-400 ring-2 ring-gold-400/40"
                : s.mark === "correct"
                  ? "border-win bg-win/20 ring-2 ring-win/40"
                  : s.mark === "wrong"
                    ? "animate-shake border-lose bg-lose/20 ring-2 ring-lose/40"
                    : s.mark === "turn"
                      ? "border-white/70"
                      : canTap
                        ? "border-gold-400/50"
                        : "border-white/10"
            } ${s.folded ? "opacity-40" : ""} ${canTap ? "cursor-pointer hover:border-gold-400 active:scale-95 disabled:cursor-default" : ""}`}
          >
            <div className="flex items-center justify-center gap-1">
              <span
                className={`text-[11px] font-black tracking-wide ${s.mark === "target" ? "text-gold-300" : "text-gold-400/90"}`}
              >
                {s.position}
              </span>
              {s.mark === "turn" && (
                <span
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-white"
                  aria-hidden
                />
              )}
            </div>
            {s.cards}
            {/* A line kept for the status from the start: a seat that acts does not grow, so the chips around it stay put. */}
            <div className="tabular min-h-[1lh] text-[10.5px] font-bold leading-tight">{s.status}</div>
            {s.bet > 0 && <span className="sr-only">{chipsLabel.replace("{n}", formatAmount(s.bet))}</span>}
          </Seat>
        );
      })}
    </section>
  );
}
