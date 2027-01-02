"use client";

import { useState } from "react";
import { formatAmount, parseAmount, postflopPotLimit, preflopPotLimit, type CalcResult } from "@/poker/betting/potLimit";
import { useI18n } from "@/i18n/useI18n";
import { PageShell } from "../Shell";
import { LinkList, LinkRow } from "../LinkRow";
import { IconBet, IconCalculator, IconClose, IconPlus } from "../Icons";

type Tab = "preflop" | "postflop";

function NumberField({
  label,
  value,
  onChange,
  placeholder,
  id,
  onEnter,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  id: string;
  onEnter?: () => void;
}) {
  return (
    <div className="flex-1">
      <label htmlFor={id} className="eyebrow mb-1.5 block">
        {label}
      </label>
      <input
        id={id}
        className="input tabular"
        inputMode="numeric"
        autoComplete="off"
        value={value === "" ? "" : formatAmount(Number(value))}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 9))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) onEnter?.();
        }}
      />
    </div>
  );
}

/** POT! as a tool: the amount follows what is typed, a bet still in its box included. */
export function PotCalculator() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("preflop");
  const [sb, setSb] = useState("400");
  const [bb, setBb] = useState("800");
  const [basePot, setBasePot] = useState("");
  const [betInput, setBetInput] = useState("");
  const [ownInput, setOwnInput] = useState("");
  const [bets, setBets] = useState<Record<Tab, number[]>>({ preflop: [], postflop: [] });

  const labels = { sb: "SB", bb: "BB", bet: t("bet"), basePot: t("basePot"), own: t("calcOwnShort") };
  const currentBets = bets[tab];

  const typed = parseAmount(betInput) ?? 0;
  const allBets = typed > 0 ? [...currentBets, typed] : currentBets;
  const own = parseAmount(ownInput) ?? 0;
  const calculate = (): CalcResult | null => {
    if (tab === "postflop") {
      const pot = parseAmount(basePot);
      return pot === null ? null : postflopPotLimit(pot, allBets, labels, own);
    }
    const s = parseAmount(sb);
    const b = parseAmount(bb);
    return s === null || !b ? null : preflopPotLimit(s, b, allBets, labels, own);
  };
  const worked = calculate();
  // What you already put in is part of the bet you face, never more.
  const ownTooBig = worked !== null && own > worked.callAmount;
  const result = ownTooBig ? null : worked;

  const switchTab = (next: Tab) => {
    setTab(next);
    setBetInput("");
    setOwnInput("");
  };

  const addBet = () => {
    if (typed > 0) setBets((b) => ({ ...b, [tab]: [...b[tab], typed] }));
    setBetInput("");
  };

  const removeBet = (i: number) => setBets((b) => ({ ...b, [tab]: b[tab].filter((_, k) => k !== i) }));

  const reset = () => {
    setBets((b) => ({ ...b, [tab]: [] }));
    setBetInput("");
    setOwnInput("");
    setBasePot("");
  };

  const tabClass = (v: Tab) =>
    `flex-1 rounded-xl py-2.5 font-bold transition ${tab === v ? "bg-gold-400/25 text-gold-200" : "text-white/70 hover:bg-white/10 hover:text-white"}`;

  return (
    <PageShell title={t("potLimitCalculator")} backHref="/learn/" icon={<IconCalculator className="h-5 w-5" />}>
      <div className="mx-auto grid w-full max-w-md items-start gap-4 md:max-w-none md:grid-cols-2">
        <div role="tablist" className="panel flex gap-1 p-1">
          <button role="tab" aria-selected={tab === "preflop"} type="button" className={tabClass("preflop")} onClick={() => switchTab("preflop")}>
            {t("preflop")}
          </button>
          <button role="tab" aria-selected={tab === "postflop"} type="button" className={tabClass("postflop")} onClick={() => switchTab("postflop")}>
            {t("postflop")}
          </button>
        </div>

        {/* On a phone the amount stays above the keyboard; on a wide screen it sits beside the boxes. */}
        <div role="status" className="overflow-hidden rounded-2xl bg-ivory text-felt-950 shadow-lift md:col-start-2 md:row-span-3 md:row-start-1">
          <div className="flex items-baseline justify-between gap-3 bg-gradient-to-b from-gold-300 to-gold-400 px-4 py-2.5 md:block md:py-5 md:text-center">
            <h2 className="shrink-0 text-sm font-extrabold">{t("potBetting")}</h2>
            <p className="tabular min-w-0 text-4xl font-black tracking-tight md:text-6xl">{result ? formatAmount(result.potLimit) : "–"}</p>
          </div>
          <p className="tabular min-h-16 whitespace-pre-line break-keep px-4 py-2.5 text-sm leading-relaxed text-felt-950/80">
            {result ? result.explanation : t(ownTooBig ? "calcOwnTooBig" : tab === "preflop" ? "calcNeedBlinds" : "calcNeedPot")}
          </p>
        </div>

        <div className="panel space-y-4 p-4 md:col-start-1">
          {tab === "preflop" ? (
            <div className="flex gap-3">
              <NumberField id="sb" label="SB" value={sb} onChange={setSb} />
              <NumberField id="bb" label="BB" value={bb} onChange={setBb} />
            </div>
          ) : (
            <NumberField id="pot" label={t("potFromPreviousStreets")} value={basePot} onChange={setBasePot} placeholder="5000" />
          )}

          <div>
            <div className="flex items-end gap-2">
              <NumberField id="bet" label={t("betRaiseAmount")} value={betInput} onChange={setBetInput} onEnter={addBet} placeholder={tab === "preflop" ? "2400" : "2500"} />
              <button type="button" className="btn-gold px-4" disabled={typed === 0} onClick={addBet}>
                <IconPlus className="h-4 w-4" /> {t("add")}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-white/55">{tab === "preflop" ? t("calcHintPreflop") : t("calcHintPostflop")}</p>
          </div>

          {currentBets.length > 0 && (
            <div>
              <h3 className="eyebrow mb-1.5">{t("addedBets")}</h3>
              <ol className="space-y-1">
                {currentBets.map((b, i) => (
                  <li key={i} className="flex items-center justify-between rounded-xl bg-felt-950/40 pl-3 tabular">
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-white/70">{i + 1}</span>
                      <span className="font-bold">{formatAmount(b)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`${t("bet")} ${i + 1} ✕`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/50 hover:bg-lose/15 hover:text-lose"
                      onClick={() => removeBet(i)}
                    >
                      <IconClose className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div>
            <NumberField id="own" label={t("calcOwn")} value={ownInput} onChange={setOwnInput} placeholder="0" />
            <p className="mt-1.5 text-xs text-white/55">{t("calcOwnHint")}</p>
          </div>

          <button type="button" className="btn-ghost w-full" onClick={reset}>
            {t("reset")}
          </button>
        </div>

        <div className="md:col-start-1">
          <LinkList>
            <li>
              <LinkRow href="/games/plo/potLimit/" title={t("calcPotPractice")} Icon={IconBet} />
            </li>
          </LinkList>
        </div>
      </div>
    </PageShell>
  );
}
