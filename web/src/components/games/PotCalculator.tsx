"use client";

import { useState } from "react";
import { formatAmount, parseAmount, postflopPotLimit, preflopPotLimit, type CalcResult } from "@/poker/betting/potLimit";
import { useI18n } from "@/i18n/useI18n";
import { PageShell } from "../Shell";
import { IconCalculator, IconClose, IconPlus } from "../Icons";

type Tab = "preflop" | "postflop";

function NumberField({
  label,
  value,
  onChange,
  placeholder,
  id,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  id: string;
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
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/[^\d,]/g, ""))}
      />
    </div>
  );
}

export function PotCalculator() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("preflop");
  const [sb, setSb] = useState("400");
  const [bb, setBb] = useState("800");
  const [basePot, setBasePot] = useState("");
  const [betInput, setBetInput] = useState("");
  const [ownInput, setOwnInput] = useState("");
  const [bets, setBets] = useState<Record<Tab, number[]>>({ preflop: [], postflop: [] });
  const [result, setResult] = useState<CalcResult | null>(null);
  const [error, setError] = useState("");

  const labels = { sb: "SB", bb: "BB", bet: t("bet"), basePot: t("basePot"), own: t("calcOwnShort") };
  const currentBets = bets[tab];

  const switchTab = (next: Tab) => {
    setTab(next);
    setResult(null);
    setError("");
    setBetInput("");
    setOwnInput("");
  };

  const addBet = () => {
    const value = parseAmount(betInput);
    if (value === null || value <= 0) {
      setError(betInput.trim() === "" ? t("enterBetAmount") : t("invalidNumberError"));
      return;
    }
    setBets((b) => ({ ...b, [tab]: [...b[tab], value] }));
    setBetInput("");
    setError("");
    setResult(null);
  };

  const removeBet = (i: number) => {
    setBets((b) => ({ ...b, [tab]: b[tab].filter((_, k) => k !== i) }));
    setResult(null);
  };

  const calculate = () => {
    // A bet still typed in the box counts too, as in the Flutter app.
    const pending = parseAmount(betInput);
    const allBets = pending && pending > 0 ? [...currentBets, pending] : currentBets;
    const own = ownInput.trim() === "" ? 0 : parseAmount(ownInput);
    if (own === null) return setError(t("invalidNumberError"));
    let r: CalcResult;
    if (tab === "preflop") {
      const s = parseAmount(sb);
      const b = parseAmount(bb);
      if (s === null || b === null || b === 0) return setError(t("invalidNumberError"));
      r = preflopPotLimit(s, b, allBets, labels, own);
    } else {
      const p = parseAmount(basePot);
      if (p === null) return setError(t("invalidNumberError"));
      r = postflopPotLimit(p, allBets, labels, own);
    }
    // What you already put in is part of the bet you face, never more.
    if (own > r.callAmount) return setError(t("calcOwnTooBig"));
    setResult(r);
    setError("");
  };

  const reset = () => {
    setBets((b) => ({ ...b, [tab]: [] }));
    setBetInput("");
    setOwnInput("");
    setBasePot("");
    setResult(null);
    setError("");
  };

  const tabClass = (v: Tab) =>
    `flex-1 rounded-xl py-2.5 font-bold transition ${tab === v ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "text-white/70 hover:bg-white/10 hover:text-white"}`;

  return (
    <PageShell title={t("potLimitCalculator")} backHref="/learn/" icon={<IconCalculator className="h-5 w-5" />}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <div role="tablist" className="panel flex gap-1 p-1">
          <button role="tab" aria-selected={tab === "preflop"} type="button" className={tabClass("preflop")} onClick={() => switchTab("preflop")}>
            {t("preflop")}
          </button>
          <button role="tab" aria-selected={tab === "postflop"} type="button" className={tabClass("postflop")} onClick={() => switchTab("postflop")}>
            {t("postflop")}
          </button>
        </div>

        <div className="panel space-y-4 p-4">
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
              <NumberField id="bet" label={t("betRaiseAmount")} value={betInput} onChange={setBetInput} placeholder={tab === "preflop" ? "2400" : "2500"} />
              <button type="button" className="btn-gold px-4" onClick={addBet}>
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
                  <li key={i} className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-felt-950/40 py-1 pl-3 pr-1 tabular">
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-white/70">{i + 1}</span>
                      <span className="font-bold">{formatAmount(b)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`${t("bet")} ${i + 1} ✕`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/50 hover:bg-lose/15 hover:text-lose"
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

          {error && <p className="text-sm text-lose">{error}</p>}

          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" onClick={reset}>
              {t("reset")}
            </button>
            <button type="button" className="btn-primary flex-[2]" onClick={calculate}>
              {t("calculate")}
            </button>
          </div>
        </div>

        {result && (
          <div role="status" className="animate-pop overflow-hidden rounded-3xl border border-gold-400/40 bg-ivory text-center text-felt-950 shadow-lift">
            <div className="bg-gradient-to-b from-gold-300 to-gold-400 px-4 pb-4 pt-3">
              <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-felt-950/70">{t("potBetting")}</h2>
              <p className="tabular text-5xl font-black tracking-tight">{formatAmount(result.potLimit)}</p>
            </div>
            <p className="tabular whitespace-pre-line px-4 py-3 text-left text-sm leading-relaxed text-felt-950/80">{result.explanation}</p>
          </div>
        )}
      </div>
    </PageShell>
  );
}
