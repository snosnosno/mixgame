"use client";

import { useState } from "react";
import { formatAmount, parseAmount, postflopPotLimit, preflopPotLimit, type CalcResult } from "@/lib/game/potLimit";
import { useI18n } from "@/i18n/useI18n";
import { PageShell, SettingsButtons } from "../Shell";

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
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-white/85">
        {label}
      </label>
      <input
        id={id}
        className="input"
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
  const [bets, setBets] = useState<Record<Tab, number[]>>({ preflop: [], postflop: [] });
  const [result, setResult] = useState<CalcResult | null>(null);
  const [error, setError] = useState("");

  const labels = { sb: "SB", bb: "BB", bet: t("bet"), basePot: t("basePot") };
  const currentBets = bets[tab];

  const switchTab = (next: Tab) => {
    setTab(next);
    setResult(null);
    setError("");
    setBetInput("");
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
    if (tab === "preflop") {
      const s = parseAmount(sb);
      const b = parseAmount(bb);
      if (s === null || b === null || b === 0) return setError(t("invalidNumberError"));
      setResult(preflopPotLimit(s, b, allBets, labels));
    } else {
      const p = parseAmount(basePot);
      if (p === null) return setError(t("invalidNumberError"));
      setResult(postflopPotLimit(p, allBets, labels));
    }
    setError("");
  };

  const reset = () => {
    setBets((b) => ({ ...b, [tab]: [] }));
    setBetInput("");
    setBasePot("");
    setResult(null);
    setError("");
  };

  const tabClass = (v: Tab) =>
    `flex-1 rounded-xl py-2.5 font-bold transition ${tab === v ? "bg-gold-400 text-felt-950" : "text-white/80 hover:bg-white/10"}`;

  return (
    <PageShell title={t("potLimitCalculator")} right={<SettingsButtons />}>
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
                + {t("add")}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-white/70">{tab === "preflop" ? t("calcHintPreflop") : t("calcHintPostflop")}</p>
          </div>

          {currentBets.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-bold text-white/85">{t("addedBets")}</h3>
              <ol className="space-y-1">
                {currentBets.map((b, i) => (
                  <li key={i} className="flex items-center justify-between rounded-lg bg-black/25 px-3 py-1.5 font-mono">
                    <span>
                      {i + 1}. {formatAmount(b)}
                    </span>
                    <button type="button" aria-label="remove" className="px-2 text-red-300 hover:text-red-200" onClick={() => removeBet(i)}>
                      ✕
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {error && <p className="text-sm text-red-300">{error}</p>}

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
          <div className="animate-pop rounded-2xl bg-gold-400 p-4 text-center text-felt-950 shadow-xl">
            <h2 className="text-sm font-bold uppercase tracking-wide">{t("potBetting")}</h2>
            <p className="font-mono text-4xl font-extrabold">{formatAmount(result.potLimit)}</p>
            <p className="mt-2 whitespace-pre-line font-mono text-sm">{result.explanation}</p>
          </div>
        )}
      </div>
    </PageShell>
  );
}
