"use client";

import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { Pot, SidePotResult } from "@/poker/betting/sidePots";
import { formatAmount } from "./NumPad";

type T = (key: MessageKey) => string;

export const fillText = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(typeof vars[k] === "number" ? formatAmount(vars[k] as number) : vars[k]));

/** "메인 팟", "사이드팟 1" … */
export const potName = (t: T, k: number) => (k === 0 ? t("spMainPot") : fillText(t("spSidePot"), { n: String(k) }));

/** "1번" / "Seat 1". */
export const seatLabel = (t: T, seat: number) => fillText(t("seatN"), { n: String(seat + 1) });

/** How one pot adds up: the layer times the players who paid it, plus partial (dead) chips. */
export function potSum(t: T, pot: Pot, name: (seat: number) => string, folded: (seat: number) => boolean) {
  const parts: string[] = [];
  if (pot.full.length) parts.push(fillText(t("spLayer"), { each: pot.level - pot.from, n: String(pot.full.length) }));
  for (const p of pot.partial) parts.push(fillText(t(folded(p.seat) ? "spDead" : "spDeadAbove"), { player: name(p.seat), amount: p.amount }));
  return parts.join(" + ");
}

/**
 * Layered view of the pots (side-pot drill explanation and the calculator): each pot's level, its
 * sum (layer × players + dead money), who can win it, and the uncalled chips handed back.
 */
export function PotBreakdown({ result, name, folded }: { result: SidePotResult; name: (seat: number) => string; folded: (seat: number) => boolean }) {
  const { t } = useI18n();
  return (
    <div className="space-y-2">
      <ol className="space-y-2">
        {result.pots.map((pot, k) => (
          <li key={k} className="rounded-xl border border-current/10 px-3 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-bold">{potName(t, k)}</span>
              <span className="tabular text-lg font-black">{formatAmount(pot.amount)}</span>
            </div>
            <p className="tabular text-sm opacity-75">
              <span className="mr-1.5 font-semibold">{fillText(t("spLevel"), { from: pot.from, level: pot.level })}</span>
              {potSum(t, pot, name, folded)}
            </p>
            <p className="text-sm">
              <span className="opacity-75">{t("spEligible")}: </span>
              <b>{pot.eligible.length ? pot.eligible.map(name).join(", ") : t("spNone")}</b>
            </p>
          </li>
        ))}
      </ol>
      {result.returned && <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm font-semibold">{fillText(t("spReturned"), { player: name(result.returned.seat), amount: result.returned.amount })}</p>}
    </div>
  );
}
