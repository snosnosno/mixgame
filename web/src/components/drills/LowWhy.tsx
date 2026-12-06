"use client";

import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { describeCards } from "@/poker/core/cards";
import { HAND_NAMES, lowShapeName } from "@/poker/eval/describe";
import type { LowDecider, LowHandNote } from "@/poker/lowNotes";
import type { LowRule } from "@/poker/variants/spec";

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));

const SHAPE_RULE: Record<LowRule, MessageKey> = { "a5-8": "whyShapeA5", a5: "whyShapeA5", "27": "whyShape27", badugi: "whyShapeBadugi", badugiAceHigh: "whyShapeBadugi" };

/** Why one low beats another, then what each hand hides (2-7 aces and straights, badugi duplicates). */
export function LowWhy({ rule, why, winner, loser, notes, name }: { rule: LowRule; why: LowDecider; winner: number; loser: number; notes: { seat: number; note: LowHandNote }[]; name: (seat: number) => string }) {
  const { lang, t } = useI18n();
  const lines: string[] = [];
  switch (why.kind) {
    case "tie":
      lines.push(t("whyTie"));
      break;
    case "none":
      lines.push(t("whyNone"));
      break;
    case "qualify":
      lines.push(fill(t("whyQualify"), { winner: name(winner) }));
      break;
    case "shape":
      lines.push(`${fill(t("whyShape"), { w: `${name(winner)} ${lowShapeName(why.winner, lang)}`, l: `${name(loser)} ${lowShapeName(why.loser, lang)}` })}. ${t(SHAPE_RULE[rule])}`);
      break;
    case "card":
      lines.push(fill(t(why.paired ? (why.position === 1 ? "whyPair" : "whyKicker") : "whyCard"), { n: t("ordinals").split(",")[why.position - 1] ?? why.position, w: why.winner, l: why.loser }));
      break;
  }
  for (const { seat, note } of notes) {
    const player = name(seat);
    if (note.kind === "straightIgnored") lines.push(fill(t("noteStraightIgnored"), { player, name: HAND_NAMES[lang][note.category] }));
    else if (note.kind === "against") lines.push(fill(t("noteAgainst"), { player, name: HAND_NAMES[lang][note.category] }));
    else if (note.kind === "aceHigh") lines.push(fill(t(note.wheel ? "noteNoWheel" : "noteAceHigh"), { player }));
    else lines.push(fill(t("noteIgnored"), { player, cards: describeCards(note.cards) }));
  }
  const vs = why.kind !== "tie" && why.kind !== "none" && winner !== loser;
  return (
    <div className="mt-2">
      <p className="text-sm font-bold text-felt-800">
        {t("whyTitle")}
        {vs && <span className="ml-1 font-semibold text-felt-950/60">· {fill(t("whyVs"), { winner: name(winner), loser: name(loser) })}</span>}
      </p>
      <ul className="mt-1 space-y-1 text-sm">
        {lines.map((l) => (
          <li key={l} className="flex gap-2">
            <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" />
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}
