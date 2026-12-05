"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { RULES_BY_PRESET, shortDeckPresetFrom, useSettings, useRecord } from "@/stores/settings";
import type { ShortDeckPreset } from "@/poker/rules/houseRules";
import { useCountdown } from "@/lib/useCountdown";
import { playSound } from "@/lib/sound";
import { createRng, randomSeed } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor, parseSeed } from "@/drills/registry";
import { PageShell, PlayerCountPicker, StartScreen, StatusBar } from "../Shell";
import { GameOverPanel } from "../GameOver";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { IconHiLow, IconPlay } from "../Icons";
import { DRILL_UI } from "./index";

type Phase = "start" | "playing" | "over" | "review";
/** Correct/wrong stays on screen this long before the next question (plan/03-design.md §1). */
const FEEDBACK_MS = 1200;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the runner is generic over each drill's own types
type Played = { n: number; q: any; a: any };

/**
 * Common shell for every drill (DrillRunner, plan/02-architecture.md §4): start screen, 60 s timer,
 * score, sounds, records and the review of every question with its explanation.
 * Questions come from `seed:n`, so a seed in the URL (?seed=abc&players=4) replays the same game.
 */
export function DrillRunner({ variant, drill }: { variant: string; drill: DrillId }) {
  const { lang, t } = useI18n();
  usePreloadDeck();
  const spec = getVariant(variant);
  const def = drillFor(spec, drill);
  const ui = DRILL_UI[drill];
  if (!def || !ui) throw new Error(`No drill ${drill} for ${variant}`);
  const [minPlayers, maxPlayers] = def.playerRange(spec);

  const record = useRecord(variant, drill);
  const submitResult = useSettings((s) => s.submitResult);
  const savedPreset = useSettings((s) => shortDeckPresetFrom(s.shortDeck));
  // Only short-deck games depend on the ranking; a link carries it (&sd=) so a replay judges alike.
  const usesPreset = spec.high === "shortDeck";
  const [preset, setPreset] = useState<ShortDeckPreset>("apt");
  const urlPreset = useRef<ShortDeckPreset | null>(null);
  const rules = RULES_BY_PRESET[usesPreset ? preset : "apt"];

  const [players, setPlayers] = useState(Math.max(minPlayers, Math.min(4, maxPlayers)));
  const [phase, setPhase] = useState<Phase>("start");
  const [seed, setSeed] = useState<string | null>(null);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [isNewBest, setIsNewBest] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const phaseRef = useRef<Phase>("start");
  const nextRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const urlSeed = useRef<string | null>(null);
  useEffect(() => () => clearTimeout(nextRef.current), []);

  // Static export: read the query on the client (no server, no Suspense boundary needed).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    urlSeed.current = parseSeed(params.get("seed"));
    urlPreset.current = params.has("sd") ? shortDeckPresetFrom(params.get("sd")) : null;
    const n = Number(params.get("players"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after hydration
    if (Number.isInteger(n) && n >= minPlayers && n <= maxPlayers) setPlayers(n);
  }, [minPlayers, maxPlayers]);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const score = log.reduce((s, p) => s + ui.points(p.a), 0);
  const total = log.reduce((s, p) => s + ui.possible(p.q), 0);

  // useCountdown keeps the latest callback, so this sees the final score.
  const timer = useCountdown(phase === "playing", () => {
    go("over");
    setIsNewBest(submitResult(variant, drill, { players, score, total }));
  });

  const question = (s: string, n: number, r = rules): Played => {
    const q = def.generate(spec, createRng(`${s}:${n}`), { players, rules: r });
    return { n, q, a: ui.begin(q) };
  };

  const start = () => {
    clearTimeout(nextRef.current);
    const s = urlSeed.current ?? randomSeed();
    const p = urlPreset.current ?? savedPreset;
    urlSeed.current = null; // "play again" deals a new game
    urlPreset.current = null;
    setSeed(s);
    setPreset(p);
    // Keep the address bar on this game so a copied link replays exactly what was played.
    window.history.replaceState(null, "", `?seed=${s}&players=${players}${usesPreset && p !== "apt" ? `&sd=${p}` : ""}`);
    setLog([]);
    setIsNewBest(false);
    setCurrent(question(s, 1, RULES_BY_PRESET[usesPreset ? p : "apt"]));
    timer.reset();
    go("playing");
  };

  const answer = (a: Played["a"]) => {
    if (!current || !seed || phaseRef.current !== "playing") return;
    const next = { ...current, a };
    setCurrent(next);
    if (!ui.isDone(next.q, a)) return;
    setLog((l) => [...l, next]);
    playSound(ui.points(a) === ui.possible(next.q) ? "correct" : "wrong");
    nextRef.current = setTimeout(() => {
      if (phaseRef.current === "playing") setCurrent(question(seed, next.n + 1));
    }, FEEDBACK_MS);
  };

  const title = `${spec.short} · ${t(`drill_${drill}` as MessageKey)}`;
  const best = record?.best[players] ?? 0;
  const reviewed = log[reviewIndex];

  return (
    <PageShell
      title={title}
      icon={<IconHiLow className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? () => go(phase === "review" ? "over" : "start") : undefined}
      backHref={`/games/${variant}/`}
    >
      {phase === "start" && (
        <StartScreen
          icon={<IconHiLow className="h-9 w-9" />}
          title={`${spec.name[lang]} · ${t(`drill_${drill}` as MessageKey)}`}
          description={`${t(ui.description)} ${t(ui.pointRule)}`}
          highScore={best}
          actions={
            <button type="button" className="btn-primary text-lg sm:min-w-44" onClick={start}>
              <IconPlay className="h-4 w-4" /> {t("startGame")}
            </button>
          }
        >
          {minPlayers < maxPlayers && <PlayerCountPicker value={players} onChange={setPlayers} min={minPlayers} max={maxPlayers} />}
        </StartScreen>
      )}

      {phase === "playing" && current && (
        <>
          <StatusBar score={score} remaining={timer.remaining} />
          <ui.Play key={current.n} spec={spec} q={current.q} a={current.a} onChange={answer} />
        </>
      )}

      {phase === "over" && (
        <GameOverPanel
          score={score}
          attempts={total}
          highScore={record?.best[players] ?? 0}
          isNewHigh={isNewBest}
          onPlayAgain={start}
          onReview={() => {
            setReviewIndex(log.length - 1);
            go("review");
          }}
        />
      )}

      {phase === "review" && reviewed && (
        <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")}>
          <ui.Review key={reviewed.n} spec={spec} q={reviewed.q} a={reviewed.a} />
          <p className="text-center text-xs text-white/45">
            {t("seed")} <span className="tabular font-mono">{seed}</span> · {t("question")} {reviewed.n}
            {minPlayers < maxPlayers && ` · ${t("playersN").replace("{n}", String(players))}`}
            {usesPreset && preset !== "apt" && ` · ${t(`sd_${preset}` as MessageKey)}`}
          </p>
        </ReviewNav>
      )}
    </PageShell>
  );
}
