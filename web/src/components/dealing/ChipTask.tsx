"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { handful, rowsOf } from "@/dealing/chipWork";
import type { DealAction, DealState } from "@/dealing/deal";
import { NumPad } from "../NumPad";
import { ChipDesk } from "./ChipDesk";
import { DeskPanel } from "./DeskPanel";

/** An all-in to be counted in the middle of a hand. */
export function ChipTask({ s, act, pass }: { s: DealState; act: (a: DealAction) => void; pass: () => void }) {
  const { t } = useI18n();
  const { seat } = s.street.at(-1)!;
  const [start] = useState(() => rowsOf(handful(s.front[seat])));
  const [value, setValue] = useState("");
  return (
    <DeskPanel title={t("chipTitle_count")}>
      <p className="break-keep px-3 py-2 text-center text-sm text-balance text-white/85 flat:hidden">{t("chipHow_count")}</p>
      <div className="flex min-h-0 flex-1 flex-col flat:flex-row lg:flex-row">
        <ChipDesk start={start} />
        <div className="px-3 pb-3 pt-2.5 flat:w-72 flat:self-end lg:w-80 lg:self-end">
          <NumPad inline compact value={value} onChange={setValue} onSubmit={() => act({ type: "count", seat, amount: Number(value) })} label={t("chipTotal")} />
          <button type="button" className="btn-ghost mt-2 w-full" onClick={pass}>
            {t("dealPassCount")}
          </button>
        </div>
      </div>
    </DeskPanel>
  );
}
