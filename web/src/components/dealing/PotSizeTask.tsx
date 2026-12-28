"use client";

import { useState } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import type { DealAction, DealState } from "@/dealing/deal";
import { NumPad } from "../NumPad";
import { DeskPanel } from "./DeskPanel";

/** A player said "pot": the dealer says how much that is, from the bets on the table. Only the pad is shown (user decision 2026-12-28). */
export function PotSizeTask({ s, act }: { s: DealState; act: (a: DealAction) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const seat = s.turn!;
  const title = fill(t("potSizeTitle"), { n: seat + 1 });
  return (
    <DeskPanel title={title} pad>
      <NumPad inline compact value={value} onChange={setValue} onSubmit={() => act({ type: "potSize", seat, amount: Number(value) })} label={title} />
    </DeskPanel>
  );
}
