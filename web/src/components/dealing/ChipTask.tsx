"use client";

import { useState } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { MIN_CHIP } from "@/poker/core/chips";
import { cutOff, float, handful, leftOver, oddLeft, rowsOf, shares, splitStacks, type Row } from "@/dealing/chipWork";
import { nextParts, type DealAction, type DealState } from "@/dealing/deal";
import { formatAmount, NumPad } from "../NumPad";
import { ChipDesk } from "./ChipDesk";
import { DeskPanel } from "./DeskPanel";

const start = (s: DealState): Row[] => {
  const seat = s.street.at(-1)?.seat ?? 0;
  if (s.step === "count") return rowsOf(handful(s.front[seat]));
  if (s.step === "change") return rowsOf(float(s.over!.chip));
  const parts = nextParts(s.payouts);
  return rowsOf(splitStacks(parts.reduce((n, p) => n + p.amount, 0), parts.length), parts.length);
};

/** Chip work in the middle of a hand: an all-in to count, change to give, or a pot to split. Keyed by the step. */
export function ChipTask({ s, act }: { s: DealState; act: (a: DealAction) => void }) {
  const { t } = useI18n();
  const [first] = useState(() => start(s));
  const [rows, setRows] = useState<readonly Row[]>(first);
  const [value, setValue] = useState("");
  /** Winners an odd chip was given to. */
  const [odd, setOdd] = useState<number[] | null>(null);

  const parts = s.step === "split" ? nextParts(s.payouts) : [];
  const seatName = (seat: number) => fill(t("dealSeat"), { n: seat + 1 });
  const changed = (r: readonly Row[]) => {
    setRows(r);
    setOdd(null);
  };

  const cut = shares(rows);
  const left = leftOver(rows) / MIN_CHIP;
  const split = (given: readonly number[]) => act({ type: "split", pot: parts[0].pot, shares: cut.map((n, i) => n + (given.includes(i) ? MIN_CHIP : 0)) });
  // Even stacks and a chip or two that cannot be divided: who gets them?
  const low = Math.min(...cut);
  const done = () => (left > 0 && left < parts.length && cut.every((n) => n - low <= MIN_CHIP) ? setOdd([]) : split([]));
  // Every stack is shared out: what is left goes to a winner by hand, here or when asked.
  const onlyOdd = left > 0 && rows.every((r) => r.left === 0 || oddLeft(r));
  const giveOdd = (i: number) => {
    const given = [...odd!, i];
    if (given.length < left) return setOdd(given);
    split(given);
    setOdd([]);
  };

  return (
    <DeskPanel title={t(`chipTitle_${s.step as "count" | "change" | "split"}`)} now={s.step === "split"}>
      <p className={`${s.step === "count" ? "flat:hidden" : ""} tabular break-keep px-3 py-2 text-center text-sm text-balance text-white/85`}>
        {s.step === "count" && t("chipHow_count")}
        {s.step === "change" && fill(t("chipHow_change"), { bet: formatAmount(s.front[s.over!.seat]), chip: formatAmount(s.over!.chip) })}
        {s.step === "split" && t(onlyOdd ? "chipHow_odd" : "chipHow_split")}
      </p>
      <div className={`flex min-h-0 flex-1 flex-col ${s.step === "count" ? "flat:flex-row lg:flex-row" : ""}`}>
      <ChipDesk start={first} count={s.step === "count"} names={s.step === "split" ? parts.map((p) => seatName(p.seat)) : undefined} onRows={changed} />
      <div className={`px-3 pb-3 pt-2.5 ${s.step === "count" ? "flat:w-72 flat:self-end lg:w-80 lg:self-end" : ""}`}>
        {s.step === "count" && <NumPad inline compact value={value} onChange={setValue} onSubmit={() => act({ type: "count", seat: s.street.at(-1)!.seat, amount: Number(value) })} label={t("chipTotal")} />}
        {s.step === "change" && (
          <button type="button" className="btn-primary w-full" disabled={cutOff(rows) === 0} onClick={() => act({ type: "change", seat: s.over!.seat, amount: cutOff(rows) })}>
            {t("chipGive")}
          </button>
        )}
        {s.step === "split" && !odd && (
          <button type="button" className="btn-primary w-full" disabled={cutOff(rows) === 0} onClick={done}>
            {t("chipSplitDone")}
          </button>
        )}
        {odd && (
          <fieldset className="flex flex-wrap items-center justify-center gap-2">
            <legend className="mb-2 w-full break-keep text-center text-sm font-bold">{fill(t("chipOdd"), { n: left - odd.length })}</legend>
            {parts.map((p, i) => (
              <button key={p.seat} type="button" autoFocus={i === 0} className="btn-ghost" disabled={odd.includes(i) || cut[i] > low} onClick={() => giveOdd(i)}>
                {seatName(p.seat)}
              </button>
            ))}
          </fieldset>
        )}
      </div>
      </div>
    </DeskPanel>
  );
}
