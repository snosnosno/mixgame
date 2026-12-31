"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { buildPots } from "@/poker/betting/sidePots";
import { PageShell } from "../Shell";
import { IconClose, IconPlus, IconSidePots } from "../Icons";
import { formatAmount } from "../NumPad";
import { fillText, PotBreakdown, seatLabel } from "../PotBreakdown";

interface Row {
  amount: string;
  folded: boolean;
}

const MIN_ROWS = 2;
const MAX_ROWS = 10;

/** S8 as a tool: each player's total for the hand → main pot, side pots, who can win each, chips back. */
export function SidePotCalculator() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 3 }, () => ({ amount: "", folded: false })));
  const set = (k: number, row: Partial<Row>) => setRows((rs) => rs.map((r, i) => (i === k ? { ...r, ...row } : r)));

  const filled = rows.filter((r) => Number(r.amount) > 0).length;
  const result = filled >= 2 ? buildPots(rows.map((r) => ({ amount: Number(r.amount) || 0, folded: r.folded }))) : null;
  const name = (s: number) => seatLabel(t, s);

  return (
    <PageShell title={t("sidePotCalculator")} backHref="/learn/" icon={<IconSidePots className="h-5 w-5" />}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <div className="panel space-y-3 p-4">
          <p className="text-xs text-white/55">{t("calcHint")}</p>
          <ol className="space-y-2">
            {rows.map((r, k) => (
              <li key={k} className="flex items-center gap-2">
                <label htmlFor={`sp-${k}`} className="tabular w-14 shrink-0 text-sm font-extrabold text-gold-300">
                  {name(k)}
                </label>
                <input
                  id={`sp-${k}`}
                  className="input tabular min-w-0 flex-1"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={t("calcContribution")}
                  value={r.amount === "" ? "" : formatAmount(Number(r.amount))}
                  onChange={(e) => set(k, { amount: e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9) })}
                />
                <button
                  type="button"
                  aria-pressed={r.folded}
                  aria-label={`${name(k)} ${t("calcFolded")}`}
                  onClick={() => set(k, { folded: !r.folded })}
                  className={`min-h-11 shrink-0 rounded-xl border px-3 text-sm font-bold transition ${r.folded ? "border-lose/60 bg-lose/20 text-lose" : "border-white/15 text-white/60 hover:bg-white/10"}`}
                >
                  {t("calcFolded")}
                </button>
                <button
                  type="button"
                  disabled={rows.length <= MIN_ROWS}
                  aria-label={fillText(t("calcRemovePlayer"), { player: name(k) })}
                  onClick={() => setRows((rs) => rs.filter((_, i) => i !== k))}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/50 hover:bg-lose/15 hover:text-lose disabled:opacity-30"
                >
                  <IconClose className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" disabled={rows.length >= MAX_ROWS} onClick={() => setRows((rs) => [...rs, { amount: "", folded: false }])}>
              <IconPlus className="h-4 w-4" /> {t("calcAddPlayer")}
            </button>
            <button type="button" className="btn-ghost flex-1" onClick={() => setRows((rs) => rs.map(() => ({ amount: "", folded: false })))}>
              {t("reset")}
            </button>
          </div>
        </div>

        <section role="status" aria-label={t("calcPots")} className="overflow-hidden rounded-3xl border border-gold-400/40 bg-ivory p-4 text-felt-950 shadow-lift">
          <h2 className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.16em] text-felt-950/70">{t("calcPots")}</h2>
          {result ? <PotBreakdown result={result} name={name} folded={(s) => rows[s].folded} /> : <p className="text-sm text-felt-950/70">{t("calcEmpty")}</p>}
        </section>
      </div>
    </PageShell>
  );
}
