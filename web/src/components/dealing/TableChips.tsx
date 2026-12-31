"use client";

import { useState } from "react";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import { MIN_CHIP } from "@/poker/core/chips";
import { cutOff, leftOver, oddLeft, shares, type Row } from "@/dealing/chipWork";
import { cutNames, type PartName } from "@/dealing/cut";
import { byBoard, type DealAction, type DealState } from "@/dealing/deal";
import { formatAmount } from "../NumPad";
import { CHIP_NAME } from "./ChipDesk";

type T = (key: MessageKey) => string;
const nameOf = (name: PartName, t: T) => (typeof name === "number" ? fill(t("dealSeat"), { n: name + 1 }) : t(name));

/** Names beside the chips in front of the dealer. Called as a function: the scene moves the direct children of its label box. */
export function chipLabels(s: DealState, rows: readonly Row[], t: T, bare: boolean) {
  const piles = s.step === "change" ? [`${t("chipTitle_change")} ${formatAmount(cutOff(rows))}`] : cutNames(s).map((n) => nameOf(n, t));
  return [
    ...rows.map((r, i) => (
      <span key={`row${r.value}`} data-at={`row:${i}`} className={CHIP_NAME}>
        {formatAmount(r.value)}
      </span>
    )),
    ...piles.map((name, k) => (
      <span key={`pile${k}`} data-at={`pile:${k}`} className={CHIP_NAME}>
        {name}
      </span>
    )),
    ...(s.step === "change"
      ? [
          <span key="paid" data-at="paid" className={CHIP_NAME}>
            {fill(t(bare ? "dealPaidBare" : "chipPaid"), { chip: formatAmount(s.over!.chip), bet: formatAmount(s.front[s.over!.seat]) })}
          </span>,
        ]
      : []),
  ];
}

/** What to do with the chips in front of the dealer: change to give, or a pot to cut in halves or shares. Keyed by the step. `row`: the stack last worked on. */
export function TableChips({ s, rows, row, act, pass }: { s: DealState; rows: readonly Row[]; row: number; act: (a: DealAction) => void; pass: () => void }) {
  const { t } = useI18n();
  /** Winners an odd chip was given to, for these rows: chips moved since take the question back. */
  const [asked, setAsked] = useState<{ rows: readonly Row[]; to: number[] } | null>(null);
  const odd = asked?.rows === rows ? asked.to : null;

  const change = s.step === "change";
  const boards = byBoard(s);
  const names = change ? [t("chipTitle_change")] : cutNames(s).map((n) => nameOf(n, t));
  const cut = shares(rows);
  const left = leftOver(rows) / MIN_CHIP;
  const split = (given: readonly number[]) => {
    const pot = s.payouts[s.payouts.length - 1].pot;
    const said = cut.map((n, i) => n + (given.includes(i) ? MIN_CHIP : 0));
    act(s.step === "halve" ? { type: "halve", pot, shares: said } : { type: "split", pot, ...(s.half && { half: s.half }), ...(s.boardOn && { board: s.boardOn }), shares: said });
  };
  // Even stacks and a chip or two that cannot be divided: who gets them?
  const low = Math.min(...cut);
  const done = () => (left > 0 && left < cut.length && cut.every((n) => n - low <= MIN_CHIP) ? setAsked({ rows, to: [] }) : split([]));
  // Every stack is shared out: what is left goes to a winner by hand, here or when asked.
  const onlyOdd = !change && left > 0 && rows.every((r) => r.left === 0 || oddLeft(r));
  const giveOdd = (i: number) => {
    const given = [...odd!, i];
    if (given.length < left) return setAsked({ rows, to: given });
    split(given);
    setAsked({ rows, to: [] });
  };
  const how = change
    ? fill(t("chipHow_change"), { n: s.over!.seat + 1 })
    : s.step === "halve"
      ? t(boards ? (onlyOdd ? "chipHow_oddBoard" : "chipHow_boards") : onlyOdd ? "chipHow_oddHalf" : s.draw ? "chipHow_halveDraw" : "chipHow_halve")
      : t(onlyOdd ? "chipHow_odd" : "chipHow_split");
  const now = rows[row];

  return (
    <section aria-label={fill(t(boards ? "chipTitle_boards" : s.step === "halve" && s.draw ? "chipTitle_halveDraw" : `chipTitle_${s.step as "change" | "halve" | "split"}`), { a: names[0] })} className="absolute inset-x-3 bottom-[4.25rem] mx-auto flex max-w-sm animate-fade-up flex-col gap-2 rounded-2xl bg-black/55 p-2.5 flat:bottom-1.5">
      {odd ? (
        <fieldset className="flex flex-wrap items-center justify-center gap-2">
          <legend className="mb-2 w-full break-keep text-center text-sm font-bold">{fill(t(boards ? "chipOddBoard" : s.step === "halve" ? "chipOddHalf" : "chipOdd"), { n: left - odd.length })}</legend>
          {names.map((name, i) => (
            <button key={name} type="button" autoFocus={i === 0} className="btn-ghost" disabled={odd.includes(i) || cut[i] > low} onClick={() => giveOdd(i)}>
              {name}
            </button>
          ))}
        </fieldset>
      ) : (
        <>
          <p className="break-keep text-center text-sm text-balance text-white/90 flat:text-[13px] flat:leading-tight">{how}</p>
          <div className="flex flex-col gap-2 sm:flex-row flat:flex-row">
            <button type="button" className="btn-primary w-full" disabled={cutOff(rows) === 0} onClick={() => (change ? act({ type: "change", seat: s.over!.seat, amount: cutOff(rows) }) : done())}>
              {t(change ? "chipGive" : "chipSplitDone")}
            </button>
            {change && (
              <button type="button" className="btn-ghost w-full" onClick={pass}>
                {t("dealPass")}
              </button>
            )}
          </div>
        </>
      )}
      {/* The stack just worked on, and what each pile has now. */}
      <p aria-live="polite" className="sr-only">
        {fill(t("chipCutNow"), { value: formatAmount(now.value), left: now.left, piles: cut.map((n, k) => `${names[k]} ${formatAmount(n)}`).join(", ") })}
      </p>
    </section>
  );
}
