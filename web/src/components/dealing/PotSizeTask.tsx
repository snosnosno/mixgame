"use client";

import { useState } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { toCall } from "@/poker/betting/noLimit";
import type { DealAction, DealState } from "@/dealing/deal";
import { formatAmount, NumPad } from "../NumPad";
import { DeskPanel } from "./DeskPanel";

/** A player said "pot": the dealer says how much that is. What is on the table is listed, for the dealer to add up. */
export function PotSizeTask({ s, act }: { s: DealState; act: (a: DealAction) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const seat = s.turn!;
  const rows = [
    { name: t("dealPot"), amount: s.pots.reduce((n, p) => n + p, 0) },
    ...s.front.flatMap((amount, i) => (amount > 0 ? [{ name: fill(t("potSizeBet"), { n: i + 1 }), amount }] : [])),
  ];
  const owed = toCall(s.table, seat);
  const title = fill(t("potSizeTitle"), { n: seat + 1 });
  return (
    <DeskPanel title={title}>
      <div className="flex min-h-0 flex-1 flex-col flat:flex-row lg:flex-row">
        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-4 py-3">
          <h2 className="break-keep text-center text-base font-bold">{title}</h2>
          <p className="mt-1 break-keep text-balance text-center text-sm text-white/75">{t(owed > 0 ? "potSizeHowRaise" : "potSizeHowBet")}</p>
          <dl className="mx-auto mt-3 w-full max-w-64 text-[15px] tabular">
            {rows.map(({ name, amount }) => (
              <div key={name} className="flex justify-between py-1">
                <dt className="text-white/75">{name}</dt>
                <dd className="font-bold">{formatAmount(amount)}</dd>
              </div>
            ))}
            {owed > 0 && (
              <div className="mt-1 flex justify-between border-t border-white/15 pt-2">
                <dt className="text-white/75">{fill(t("potSizeCall"), { n: seat + 1 })}</dt>
                <dd className="font-bold text-gold-300">{formatAmount(owed)}</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="px-3 pb-3 pt-2.5 flat:w-72 flat:self-end lg:w-80 lg:self-end">
          <NumPad inline compact value={value} onChange={setValue} onSubmit={() => act({ type: "potSize", seat, amount: Number(value) })} label={title} />
        </div>
      </div>
    </DeskPanel>
  );
}
