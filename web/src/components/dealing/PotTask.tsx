"use client";

import { useState } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { playSound } from "@/lib/sound";
import { stackAt, type ChipPlace } from "@/drills/payout/payout";
import { expectedAction, type DealAction, type DealState } from "@/dealing/deal";
import { betChips, chipsIn, moveChips, potWork, wrongPots, type BetChip } from "@/dealing/potWork";
import { ChipColumn, chipLabel } from "../Chips";
import { buzz, useChipDrag } from "../drills/useChipDrag";
import { formatAmount, NumPad } from "../NumPad";
import { DeskPanel } from "./DeskPanel";

/** Chips drawn in one column; the number under it says how many there are. */
const HIGH = 5;
const KINDS = [500_000, 100_000, 25_000, 5000, 1000, 500, 100] as const;
const WAYS = ["chips", "math"] as const;

const kindsOf = (chips: readonly BetChip[]) => KINDS.flatMap((value) => {
  const n = chips.filter((c) => c.value === value).length;
  return n > 0 ? [{ value, n }] : [];
});

/** All-ins of different sizes: the dealer makes the pot and the side pots, by moving the chips or by working out the amounts. */
export function PotTask({ s, act }: { s: DealState; act: (a: DealAction) => void }) {
  const { t } = useI18n();
  const [work] = useState(() => potWork(s));
  const [chips, setChips] = useState<readonly BetChip[]>(() => betChips(work.bets, work.layers));
  const [typed, setTyped] = useState<readonly string[]>(() => work.layers.map(() => ""));
  const [way, setWay] = useState<(typeof WAYS)[number]>("chips");
  /** The pot being made. */
  const [now, setNow] = useState(0);
  const [wrong, setWrong] = useState<readonly number[]>([]);

  const first = s.pots.length - 1;
  const potName = (k: number) => fill(t(k === 0 ? "dealPot" : "dealSide"), { n: k });
  const seatName = (seat: number) => fill(t("dealSeat"), { n: seat + 1 });
  const inPot = (k: number) => chipsIn(chips, k) + (k === 0 ? work.base : 0);

  const move = (from: ChipPlace, to: ChipPlace | null, value: number, n: number) => {
    const pot = typeof to === "string" && to !== "pot" ? Number(to.slice(1)) : null;
    setChips((all) => moveChips(all, typeof from === "number" ? { seat: from } : { pot: Number(from.slice(1)) }, value, n, pot));
    setWrong([]);
    playSound("chip");
    buzz();
  };
  const drag = useChipDrag(move, (from, value, n) => {
    const to = typeof from === "number" ? stackAt(now) : null;
    move(from, to, value, n);
    return document.querySelector(to ? `[data-drop="${to}"]` : `[data-pots]`);
  });

  const give = (amounts: readonly number[]) => {
    const right = expectedAction(s);
    if (right?.type === "pots") setWrong(wrongPots(amounts, right.amounts));
    act({ type: "pots", amounts });
  };
  /** The next pot without an amount, or all of them are given. */
  const submit = () => {
    const empty = typed.findIndex((v) => v === "");
    if (empty >= 0) return setNow(empty);
    give(typed.map(Number));
  };
  const type = (v: string) => {
    setTyped((all) => all.map((x, k) => (k === now ? v : x)));
    setWrong([]);
  };

  const column = (from: ChipPlace, who: string, { value, n }: { value: number; n: number }, size: number) => (
    <button
      key={value}
      type="button"
      aria-label={fill(t("potChip"), { who, value: formatAmount(value), n })}
      onPointerDown={(e) => drag.grab(e, from, value, n * value)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => drag.click(e, from, value)}
      className="flex min-w-10 cursor-grab touch-none select-none flex-col items-center justify-end rounded-lg px-0.5 pb-0.5 transition active:scale-95 focus-visible:outline-2 focus-visible:outline-gold-300"
    >
      <ChipColumn d={value} count={Math.min(n, HIGH)} size={size} />
      <span className="tabular mt-0.5 whitespace-nowrap text-[11px] font-bold leading-none text-white/85">
        {chipLabel(value)}×{n}
      </span>
    </button>
  );

  return (
    <DeskPanel title={t("chipTitle_pots")}>
      <div className="flex min-h-0 flex-1 flex-col flat:flex-row lg:flex-row">
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 px-2.5 pt-2.5">
          <div role="group" aria-label={t("chipTitle_pots")} className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1">
            {WAYS.map((w) => (
              <button key={w} type="button" aria-pressed={way === w} onClick={() => { setWay(w); setWrong([]); }} className={`h-9 rounded-lg text-sm font-bold transition ${way === w ? "bg-gold-400 text-felt-950" : "text-white/85 hover:bg-white/10"}`}>
                {t(w === "chips" ? "potByChips" : "potByMath")}
              </button>
            ))}
          </div>
          <p className="shrink-0 break-keep text-center text-[13px] leading-snug text-white/80 flat:hidden">{t(way === "chips" ? "potHowChips" : "potHowMath")}</p>
          {work.base > 0 && <p className="tabular shrink-0 text-center text-[13px] font-bold text-gold-200">{fill(t("potSoFar"), { amount: formatAmount(work.base) })}</p>}
          <ul className={`grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto pb-1.5 ${way === "chips" ? "grid-cols-2" : "grid-cols-3"}`}>
            {work.bets.map((b) => {
              const mine = chips.filter((c) => c.seat === b.seat && c.pot === null);
              const left = way === "chips" ? mine.reduce((n, c) => n + c.value, 0) : b.amount;
              return (
                <li key={b.seat} data-bet={b.seat} className={`rounded-xl border border-white/10 bg-white/[0.04] px-2 py-1.5 ${b.folded ? "text-white/70" : "text-white"}`}>
                  <p className={`tabular flex flex-wrap items-baseline gap-x-1.5 text-[13px] font-bold leading-tight ${way === "chips" ? "justify-between" : "flex-col items-center"}`}>
                    <span>
                      {seatName(b.seat)} {b.folded ? t("nlFold") : b.allIn ? fill(t("dealAllIn"), { to: "" }).trim() : ""}
                    </span>
                    <span className="text-gold-300">{formatAmount(left)}</span>
                  </p>
                  {way === "chips" && <div className="mt-1 flex min-h-12 items-end gap-0.5">{kindsOf(mine).map((k) => column(b.seat, seatName(b.seat), k, 30))}</div>}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="shrink-0 px-2.5 pb-2.5 pt-2 flat:w-80 flat:pb-1 flat:pt-1 flat:overflow-y-auto lg:w-96">
          <div data-pots className={`mb-2 grid gap-1.5 flat:mb-1 ${work.layers.length > 2 ? "grid-cols-3" : "grid-cols-2"}`}>
            {work.layers.map((_, k) => {
              const place = stackAt(k);
              const name = potName(first + k);
              const edge = wrong.includes(k) ? "border-red-400 bg-red-500/15" : drag.over === place || now === k ? "border-gold-400 bg-gold-400/10" : "border-white/15 bg-white/[0.04]";
              return (
                <div key={k} data-drop={place} data-wrong={wrong.includes(k) || undefined} className={`flex min-w-0 flex-col rounded-xl border-2 ${edge}`}>
                  <button type="button" aria-pressed={now === k} onClick={() => setNow(k)} className="flex min-h-11 flex-col items-center justify-center rounded-lg px-1 text-center leading-tight focus-visible:outline-2 focus-visible:outline-gold-300">
                    <span className="text-[13px] font-bold text-white">{name}</span>
                    <span className="tabular text-[15px] font-extrabold text-gold-300">{way === "chips" ? formatAmount(inPot(k)) : typed[k] === "" ? "?" : formatAmount(Number(typed[k]))}</span>
                  </button>
                  {way === "chips" && <div className="flex min-h-11 flex-wrap items-end justify-center gap-y-1 pb-1">{kindsOf(chips.filter((c) => c.pot === k)).map((c) => column(place, name, c, 22))}</div>}
                </div>
              );
            })}
          </div>
          {way === "chips" ? (
            <button type="button" className="btn-primary w-full" disabled={chips.some((c) => c.pot === null)} onClick={() => give(work.layers.map((_, k) => inPot(k)))}>
              {t("potDone")}
            </button>
          ) : (
            <NumPad inline compact hideDisplay value={typed[now]} onChange={type} onSubmit={submit} label={potName(first + now)} submitLabel={typed.some((v, k) => v === "" && k !== now) ? t("chipNext") : undefined} />
          )}
        </div>
      </div>
      {drag.layer}
    </DeskPanel>
  );
}
