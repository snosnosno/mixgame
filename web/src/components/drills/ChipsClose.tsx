"use client";

import { useMemo } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { sumChips, withoutChips } from "@/poker/betting/chipRuling";
import type { ChipQuestion } from "@/drills/noLimit/chips";
import type { NLQuestion } from "@/drills/noLimit/noLimit";
import { tableView } from "@/drills/noLimit/table";
import { formatAmount } from "../NumPad";
import { chipCards } from "@/dealing/quiz/drillCards";
import { QuizTable, type QuizSeat } from "../quiz/QuizTable";
import { fillAmounts as fill, sceneRound } from "./SceneTable";

type T = (key: MessageKey) => string;

/** "콜 1,100" for the call, "레이즈 → 1,700" for anything above it. */
export const chipTotalText = (t: T, q: NLQuestion, to: number) => fill(t(to === q.currentBet ? "nlChipCall" : "nlRaise"), { to });

/** The words over a line of chips. */
const WORD = "tabular absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-black/70 px-1.5 text-[13px] font-extrabold leading-5";
const NOBODY: readonly QuizSeat[] = [];
const NONE: readonly number[] = [];

/** The chips in front of the player from close by, one by one: those already out (some pulled back) and the new ones. */
export function ChipsClose({ q, chips, draw }: { q: NLQuestion; chips: ChipQuestion; draw: boolean }) {
  const { t } = useI18n();
  const cards = useMemo(() => chipCards(chips), [chips]);
  const bet = tableView(q).seats[q.target].bet;
  const stayed = withoutChips(chips.prior, chips.pulled);
  const note = sumChips(chips.prior) > bet && ` (${fill(t("nlChipsNoChange"), { bet })})`;
  const lines = [
    { at: "prior", name: t("nlChipsPrior"), own: stayed, note, tone: "text-white" },
    // All of them taken back: this is then the line of the chips that were out.
    { at: "pulled", name: stayed.length > 0 ? t("nlChipsPulled") : `${t("nlChipsPrior")}: ${t("nlChipsPulled")}`, own: chips.pulled, note: stayed.length === 0 && note, tone: "text-orange-300" },
    { at: "added", name: t("nlChipsAdded"), own: chips.added, note: false, tone: "text-gold-300" },
  ];
  return (
    <div className="flex flex-1 flex-col" data-chips>
      <QuizTable
        cards={cards}
        seats={NOBODY}
        lifted={NONE}
        lit={null}
        titles={[]}
        note={
          <span className="tabular">
            {t(sceneRound(q.street, q.board?.length ?? 0, draw))} · {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
          </span>
        }
        asking={false}
        over={(areas) =>
          lines.map(({ at, name, own, note, tone }) => {
            const b = areas[at];
            return own.length > 0 && b && (
              <section key={at} aria-label={name} className={`${WORD} ${tone}`} style={{ left: b.left + b.width / 2, top: b.top - 3 }}>
                {name}
                {note && <span className="text-white/85">{note}</span>}
                <span className="sr-only">{own.map(formatAmount).join(" + ")}</span>
              </section>
            );
          })
        }
        className="flex-1"
      />
    </div>
  );
}

/** The same in words, for the explanation. */
export function ChipsText({ chips }: { chips: ChipQuestion }) {
  const { t } = useI18n();
  const stayed = withoutChips(chips.prior, chips.pulled);
  const lines: [MessageKey, readonly number[]][] = [["nlChipsPrior", stayed], ["nlChipsPulled", chips.pulled], ["nlChipsAdded", chips.added]];
  return (
    <dl className="tabular space-y-1 rounded-2xl bg-felt-950/[0.05] p-3 text-[15px]">
      {lines.filter(([, own]) => own.length > 0).map(([name, own]) => (
        <div key={name} className="flex justify-between gap-3">
          <dt>{t(name)}</dt>
          <dd className="text-right font-semibold">{own.map(formatAmount).join(" + ")}</dd>
        </div>
      ))}
    </dl>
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
