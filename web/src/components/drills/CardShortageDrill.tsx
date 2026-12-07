"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { DECK_SIZE, SHORTAGE_ACTIONS, shortagePoints, startShortage, type ShortageAction, type ShortageAnswer, type ShortageQuestion } from "@/drills/cardShortage/cardShortage";
import { CardBack } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";

const STREETS: MessageKey[] = ["street3", "street4", "street5", "street6", "street7"];
const ACTION_KEY: Record<ShortageAction, MessageKey> = { normal: "csNormal", scramble: "csScramble", community: "csCommunity" };

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/** Players in on each street so far; 7th street is the one about to be dealt. */
function HandSoFar({ q }: { q: ShortageQuestion }) {
  const { t } = useI18n();
  return (
    <section className="panel mx-auto mb-4 w-full max-w-md px-4 py-3" aria-label={t("csHand")}>
      <h2 className="eyebrow mb-2 text-center">{t("csHand")}</h2>
      <ol className="space-y-1.5">
        {q.live.map((n, s) => (
          <li key={s} className={`flex items-center justify-between gap-3 text-[15px] ${s === 4 ? "font-bold text-gold-200" : "text-white/85"}`}>
            <span>{t(STREETS[s])}</span>
            <span className="flex items-center gap-2">
              {s > 0 && s < 4 && <span className="text-[11px] font-semibold text-white/60">{t("csBurnFirst")}</span>}
              <span className="tabular">{fill(t(s === 4 ? "csStillIn" : s === 0 ? "csDealtThree" : "csPlayers"), { n })}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center justify-center gap-2 text-sm text-white/60">
        <span className="flex" aria-hidden>
          {[0, 1, 2].map((k) => (
            <CardBack key={k} width={22} style={{ marginLeft: k === 0 ? 0 : -17 }} />
          ))}
        </span>
        {fill(t("csDeckNote"), { deck: DECK_SIZE })}
      </div>
    </section>
  );
}

function Choices({ q, a, onPick }: { q: ShortageQuestion; a: ShortageAnswer; onPick?: (x: ShortageAction) => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto grid w-full max-w-md gap-2">
      {SHORTAGE_ACTIONS.map((x) => {
        const done = a.pick !== null;
        const tone = !done ? "border-white/15 hover:border-gold-400/60" : x === q.answer ? "border-win bg-win/15" : x === a.pick ? "border-lose bg-lose/15" : "border-white/10 opacity-60";
        return (
          <button key={x} type="button" disabled={!onPick} onClick={() => onPick?.(x)} className={`min-h-12 rounded-xl border-[1.5px] bg-felt-950/40 px-4 py-2.5 text-left text-[15px] font-semibold transition ${tone}`}>
            {t(ACTION_KEY[x])}
          </button>
        );
      })}
    </div>
  );
}

/** The count, step by step: cards dealt, burns, the stub, what 7th street needs. */
export function CardShortageExplain({ q }: { q: ShortageQuestion }) {
  const { t } = useI18n();
  const [p3, p4, p5, p6, p7] = q.live;
  const need = p7 + 1;
  const lines = [
    fill(t("csWhyDealt"), { p3, three: 3 * p3, p4, p5, p6, later: p4 + p5 + p6, dealt: q.dealt }),
    fill(t("csWhyBurns"), { burns: q.burns }),
    fill(t("csWhyStub"), { deck: DECK_SIZE, dealt: q.dealt, burns: q.burns, stub: q.stub }),
    fill(t("csWhyNeed"), { p7, need }),
  ];
  const vars = { stub: q.stub, need, pool: q.stub + q.burns, scrambled: q.scrambled, p7 };
  const verdict = fill(t(q.answer === "normal" ? "csWhyNormal" : q.answer === "scramble" ? "csWhyScramble" : "csWhyCommunity"), vars);
  return (
    <div className="space-y-3">
      <ol className="space-y-2">
        {lines.map((l, i) => (
          <li key={l} className="flex gap-2">
            <span className="tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-felt-700/15 text-xs font-bold text-felt-800">{i + 1}</span>
            <span className="tabular">{l}</span>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm font-semibold">{verdict}</p>
      <p className="text-sm">{t("csDeadCards")}</p>
      <p className="text-sm text-felt-950/70">{t("csRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, a }: { q: ShortageQuestion; a: ShortageAnswer }) {
  const { t } = useI18n();
  const ok = shortagePoints(q, a) === 1;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {fill(t("csStubLeft"), { stub: q.stub, p7: q.live[4] })}
    </Feedback>
  );
}

function Ask() {
  const { t } = useI18n();
  return <p className="mb-3 text-center text-[17px] font-bold text-gold-200">{t("csAsk")}</p>;
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: ShortageQuestion; a: ShortageAnswer; onChange: (a: ShortageAnswer) => void }) {
  const done = a.pick !== null;
  return (
    <>
      <HandSoFar q={q} />
      <Ask />
      <Choices q={q} a={a} onPick={done ? undefined : (pick) => onChange({ pick })} />
      {done && (
        <div className="mx-auto mt-3 w-full max-w-md">
          <Verdict q={q} a={a} />
        </div>
      )}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: ShortageQuestion; a: ShortageAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <HandSoFar q={q} />
      <Ask />
      <Choices q={q} a={a} />
      <div className="mx-auto mt-3 w-full max-w-md space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <CardShortageExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const cardShortageUI: DrillUI<ShortageQuestion, ShortageAnswer> = {
  description: "cardShortageDrillDescription",
  pointRule: "onePointEach",
  begin: startShortage,
  isDone: (_q, a) => a.pick !== null,
  points: shortagePoints,
  possible: () => 1,
  Play,
  Review,
};
