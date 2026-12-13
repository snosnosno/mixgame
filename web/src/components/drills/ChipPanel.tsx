"use client";

import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { sumChips, withoutChips } from "@/poker/betting/chipRuling";
import type { ChipQuestion } from "@/drills/noLimit/chips";
import type { NLQuestion } from "@/drills/noLimit/noLimit";
import { tableView } from "@/drills/noLimit/table";
import { formatAmount } from "../NumPad";
import { Chip } from "../BetTable";
import { fillAmounts as fill } from "./SceneTable";

type T = (key: MessageKey) => string;

/** "콜 1,100" for the call, "레이즈 → 1,700" for anything above it. */
export const chipTotalText = (t: T, q: NLQuestion, to: number) => fill(t(to === q.currentBet ? "nlChipCall" : "nlRaise"), { to });

function Chips({ chips, pulled }: { chips: readonly number[]; pulled?: boolean }) {
  return (
    <span className="flex flex-wrap justify-center gap-0.5">
      {chips.map((c, i) => (
        <Chip key={i} value={c} pulled={pulled} />
      ))}
      <span className="sr-only">{chips.map(formatAmount).join(" + ")}</span>
    </span>
  );
}

/** The chips in front of the player, one by one: those already out (some pulled back) and the new ones. */
export function ChipPanel({ q, chips, className = "" }: { q: NLQuestion; chips: ChipQuestion; className?: string }) {
  const { t } = useI18n();
  const stayed = withoutChips(chips.prior, chips.pulled);
  const bet = tableView(q).seats[q.target].bet;
  return (
    <div className={`grid grid-cols-2 gap-2 ${className}`} data-chips>
      {/* Dark felt in the explanation sheet too, so the chips look the same everywhere. */}
      <section className="rounded-xl bg-felt-950/80 p-2 text-center text-white" aria-label={t("nlChipsPrior")}>
        <h3 className="mb-1 text-xs font-bold text-white/75">{t("nlChipsPrior")}</h3>
        {stayed.length > 0 && <Chips chips={stayed} />}
        {chips.pulled.length > 0 && (
          <div className="mt-1 rounded-lg border border-dashed border-white/30 p-1">
            <span className="block text-[11px] font-bold text-orange-300">{t("nlChipsPulled")}</span>
            <Chips chips={chips.pulled} pulled />
          </div>
        )}
        {sumChips(chips.prior) > bet && <span className="mt-1 block text-[11px] text-white/75">{fill(t("nlChipsNoChange"), { bet })}</span>}
      </section>
      <section className="rounded-xl bg-felt-950/80 p-2 text-center text-white ring-1 ring-gold-400/60" aria-label={t("nlChipsAdded")}>
        <h3 className="mb-1 text-xs font-bold text-gold-300">{t("nlChipsAdded")}</h3>
        <Chips chips={chips.added} />
      </section>
    </div>
  );
}

/** The flowchart's questions in order, each with this hand's numbers. */
export function chipRulingLines(t: T, q: NLQuestion, { prior, added, ruling }: ChipQuestion): string[] {
  const { total, covers, handling, reason, action, to } = ruling;
  const chip = Math.min(...added);
  const vars = { prior: sumChips(prior), call: q.currentBet, full: q.lastFull, total, chip, rest: total - chip, min: q.minRaiseTo, half: q.currentBet + q.lastFull / 2 };
  const together = covers || handling === "part";
  const keys: MessageKey[] = [covers ? "nlWhyChipsCovers" : handling === "left" ? "nlWhyChipsLeft" : handling === "all" ? "nlWhyChipsAll" : "nlWhyChipsPart"];
  if (reason === "overchip") keys.push("nlWhyChipsOver");
  else if (reason === "needed") keys.push("nlWhyChipsNeeded");
  else {
    if (!together) keys.push("nlWhyChipsSpare");
    keys.push(action === "raise" ? "nlWhyChipsHalfYes" : "nlWhyChipsHalfNo");
    if (action === "raise") keys.push(to > total ? "nlWhyChipsToMin" : "nlWhyChipsToTotal");
  }
  return keys.map((k) => fill(t(k), vars));
}
