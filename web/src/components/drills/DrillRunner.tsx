"use client";

import { isCommonDrill } from "@/lib/groups";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { useSettings, useRecord, useHouseRules } from "@/stores/settings";
import { decodeShortDeck, encodeShortDeck, isDefaultRules, resolveHouseRules, type HouseRules } from "@/poker/rules/houseRules";
import { useCountdown } from "@/lib/useCountdown";
import { playSound } from "@/lib/sound";
import { track } from "@/lib/analytics";
import { createRng, randomSeed } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor, parseSeed } from "@/drills/registry";
import { BlindPicker, PageShell, PlayerCountPicker, StartScreen, StatusBar, StreakBanner } from "../Shell";
import { GameOverPanel } from "../GameOver";
import { ReviewNav } from "../ReviewNav";
import { ShareResult } from "../ShareResult";
import { usePreloadDeck } from "../PlayingCard";
import { IconChevron, IconHiLow, IconPlay } from "../Icons";
import { AutoExplain, DrillPause, ExplainNext, usePauseHolders } from "@/lib/drillPause";
import { MissedTags } from "../Weakness";
import { progressNow, ResultRewards } from "../Progress";
import { badgeStates, newBadges, rankFor, STREAK_MILESTONES, type ProgressStats } from "@/stores/progress";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { claimProgress, newPlayId, useAccess, useAdFree, useCreditToday, useCredits } from "@/stores/credits";
import { useNotes } from "@/stores/notes";
import { useToday } from "@/lib/useToday";
import { AdBanner, CreditsGained, LockGate, PlayCost, RewardedAdButton, useCreditError } from "../credits/Credits";
import { AdGate } from "../AdGate";
import { adDue, countGame } from "@/ads/gate";
import { DRILL_UI } from "./index";

type Phase = "start" | "ad" | "playing" | "over" | "review";
/** A right answer stays on screen this long before the next question; a wrong one waits for "next". */
const FEEDBACK_MS = 900;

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

  const [players, setPlayers] = useState(Math.max(minPlayers, Math.min(4, maxPlayers)));
  // Drills with blind levels: the big blind picked on the start screen (null = random).
  const [bigBlind, setBigBlind] = useState<number | null>(null);
  // A missed question waits (clock stopped) until "next"; replays of the betting stop the clock too.
  const [waiting, setWaiting] = useState(false);
  const [explain, setExplain] = useState(false);
  const [replaying, pauseClock] = usePauseHolders();
  // Read out every verdict through one live region that is always on the page (screen readers skip
  // regions inserted with their text already in them).
  const [announce, setAnnounce] = useState("");
  const questionRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("start");
  const [seed, setSeed] = useState<string | null>(null);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [isNewBest, setIsNewBest] = useState(false);
  // Progress around saving the result: experience, rank and badges gained by this game.
  const [rewards, setRewards] = useState<{ before: ProgressStats; after: ProgressStats } | null>(null);
  // A streak milestone banner (3, 5, 10 … in a row), cleared after a moment.
  const [milestone, setMilestone] = useState<number | null>(null);
  const [creditsGained, setCreditsGained] = useState(0);
  // With credits on, each round is paid when it starts: pass, today's free rounds, then a credit.
  const today = useToday();
  // The ledger's day: Korea's in remote mode, like the server's.
  const creditDay = useCreditToday();
  const creditsReady = useCredits((s) => s.ready);
  const access = useAccess(creditDay);
  const adFree = useAdFree();
  const play = useCredits((s) => s.play);
  const errorText = useCreditError();
  // The id this start attempt is paid under; a retry after a lost answer reuses it, so it costs once.
  const playIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const milestoneRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [reviewIndex, setReviewIndex] = useState(0);
  const phaseRef = useRef<Phase>("start");
  const nextRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const urlSeed = useRef<string | null>(null);
  // House rules: the saved options, unless a shared link names its own (?sd=10).
  const savedRules = useHouseRules();
  const urlRules = useRef<HouseRules | null>(null);
  const rulesRef = useRef<HouseRules>(savedRules);
  useEffect(
    () => () => {
      clearTimeout(nextRef.current);
      clearTimeout(milestoneRef.current);
    },
    [],
  );

  // Static export: read the query on the client (no server, no Suspense boundary needed).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    urlSeed.current = parseSeed(params.get("seed"));
    const sd = decodeShortDeck(params.get("sd"));
    if (sd) urlRules.current = resolveHouseRules({ shortDeck: sd });
    const n = Number(params.get("players"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after hydration
    if (Number.isInteger(n) && n >= minPlayers && n <= maxPlayers) setPlayers(n);
    const bb = Number(params.get("bb"));
    if (def.blindLevels?.some((b) => b.big === bb)) setBigBlind(bb);
  }, [minPlayers, maxPlayers, def]);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const score = log.reduce((s, p) => s + ui.points(p.q, p.a), 0);
  const total = log.reduce((s, p) => s + ui.possible(p.q), 0);
  // Question types for the weakness analysis (drills that tag their questions).
  const tags = ui.tag ? log.map((p) => ({ tag: ui.tag!(p.q), correct: ui.points(p.q, p.a) === ui.possible(p.q) })) : [];

  const results = log.map((p) => ui.points(p.q, p.a) === ui.possible(p.q));
  const streaks = results.reduce<number[]>((acc, ok) => [...acc, ok ? (acc.at(-1) ?? 0) + 1 : 0], []);
  const streak = streaks.at(-1) ?? 0;
  const bestStreak = Math.max(0, ...streaks);

  // useCountdown keeps the latest callback, so this sees the final score.
  const timer = useCountdown(phase === "playing" && !waiting && !replaying, () => {
    go("over");
    setMilestone(null);
    const before = progressNow();
    const newBest = submitResult(variant, drill, { players, score, total, tags, streak: bestStreak, questions: log.length });
    const after = progressNow();
    countGame();
    setIsNewBest(newBest);
    setRewards({ before, after });
    void (async () => {
      const n = await claimProgress(badgeStates(after).filter((b) => b.earned).map((b) => b.id), rankFor(after.xp).index);
      setCreditsGained(n);
    })();
    if (newBest || rankFor(after.xp).index > rankFor(before.xp).index || newBadges(before, after).length > 0) setTimeout(() => playSound("fanfare"), 250);
    track("drill-finish", variant, drill);
  });

  const question = (s: string, n: number): Played => {
    const q = def.generate(spec, createRng(`${s}:${n}`), { players, rules: rulesRef.current, bigBlind: bigBlind ?? undefined });
    return { n, q, a: ui.begin(q) };
  };

  /** Pays for the round when credits are on; false (with the reason on the start screen) when it can't start. */
  const pay = async () => {
    if (!CREDITS_ENABLED) return true;
    playIdRef.current ??= newPlayId();
    startingRef.current = true;
    setStarting(true);
    const r = await play(playIdRef.current);
    startingRef.current = false;
    setStarting(false);
    if (r.ok) {
      playIdRef.current = null; // the next round is a new one
      return true;
    }
    // Out of rounds: the lock screen shows once the ledger says so; the message covers the moment before.
    setStartError(r.error === "offline" ? t("needOnline") : errorText(r.error));
    go("start");
    return false;
  };

  const start = async () => {
    clearTimeout(nextRef.current);
    if (startingRef.current) return;
    // Out of rounds: the lock screen, not an ad first that leads to it.
    if (CREDITS_ENABLED && access === "locked") return go("start");
    if (adDue(adFree)) return go("ad");
    setStartError("");
    if (!(await pay())) return;
    setCreditsGained(0);
    const s = urlSeed.current ?? randomSeed();
    urlSeed.current = null; // "play again" deals a new game
    rulesRef.current = urlRules.current ?? savedRules;
    urlRules.current = null; // like the seed, a link's house rules apply to its own game only
    setSeed(s);
    // Keep the address bar on this game so a copied link replays exactly what was played.
    const sd = spec.high === "shortDeck" && !isDefaultRules(rulesRef.current) ? `&sd=${encodeShortDeck(rulesRef.current.shortDeck)}` : "";
    const bb = bigBlind !== null && def.blindLevels ? `&bb=${bigBlind}` : "";
    window.history.replaceState(null, "", `?seed=${s}&players=${players}${sd}${bb}`);
    setLog([]);
    setAnnounce("");
    setWaiting(false);
    setExplain(false);
    setIsNewBest(false);
    setRewards(null);
    setMilestone(null);
    setCurrent(question(s, 1));
    timer.reset();
    track("drill-start", variant, drill);
    go("playing");
  };

  const answer = (a: Played["a"]) => {
    if (!current || !seed || phaseRef.current !== "playing") return;
    const next = { ...current, a };
    setCurrent(next);
    if (!ui.isDone(next.q, a)) return;
    setLog((l) => [...l, next]);
    const right = ui.points(next.q, a) === ui.possible(next.q);
    const run = right ? streak + 1 : 0;
    const hit = (STREAK_MILESTONES as readonly number[]).includes(run) || (run > 30 && run % 10 === 0);
    playSound(hit ? "combo" : right ? "correct" : "wrong");
    if (hit) {
      setMilestone(run);
      clearTimeout(milestoneRef.current);
      milestoneRef.current = setTimeout(() => setMilestone(null), 1400);
    }
    setAnnounce(`${next.n}. ${t(right ? "correctTitle" : "wrongTitle")}`);
    if (!right) {
      const sd = spec.high === "shortDeck" && !isDefaultRules(rulesRef.current) ? encodeShortDeck(rulesRef.current.shortDeck) : undefined;
      useNotes.getState().miss({ variant, drill, seed: `${seed}:${next.n}`, players, sd, bb: bigBlind ?? undefined });
      setWaiting(true);
      return;
    }
    nextRef.current = setTimeout(() => {
      if (phaseRef.current === "playing") setCurrent(question(seed, next.n + 1));
    }, FEEDBACK_MS);
  };

  const nextQuestion = () => {
    if (!current || !seed) return;
    setWaiting(false);
    setExplain(false);
    setCurrent(question(seed, current.n + 1));
  };

  // Keyboard and screen reader users stay in the question: when the focused control goes away (a new
  // question, the next half of a split pot), focus moves to the question instead of the page top.
  useEffect(() => {
    if (phase !== "playing") return;
    const el = document.activeElement;
    if (!el || el === document.body) questionRef.current?.focus({ preventScroll: true });
  }, [phase, current, explain]);

  // After a miss the verdict is the last thing in the question: bring it up above the bottom bar.
  useEffect(() => {
    if (!waiting) return;
    const id = requestAnimationFrame(() => questionRef.current?.scrollIntoView({ block: "end", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    return () => cancelAnimationFrame(id);
  }, [waiting]);

  const openReview = (i: number) => {
    setReviewIndex(i);
    go("review");
  };

  const common = isCommonDrill(variant, drill);
  const drillName = t(`drill_${drill}` as MessageKey);
  const best = record?.best[players] ?? 0;
  const reviewed = log[reviewIndex];

  return (
    <PageShell
      title={drillName}
      game={common ? undefined : { short: spec.short, name: spec.name[lang] }}
      icon={<IconHiLow className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? () => go(phase === "review" ? "over" : "start") : undefined}
      backHref={common ? "/" : `/games/${variant}/`}
    >
      {phase === "start" && CREDITS_ENABLED && (!creditsReady || access === null) && <div className="min-h-[50dvh]" aria-busy="true" />}

      {phase === "start" && creditsReady && access === "locked" && <LockGate />}

      {phase === "start" && (!CREDITS_ENABLED || (creditsReady && access !== null && access !== "locked")) && (
        <StartScreen
          icon={<IconHiLow className="h-9 w-9" />}
          title={common ? drillName : `${spec.name[lang]} · ${drillName}`}
          steps={t(`steps_${drill}` as MessageKey).split("|")}
          note={`${t(ui.pointRule)} · ${t("startHowto")}`}
          highScore={best}
          actions={
            <div className="flex w-full flex-col items-center gap-1.5">
              <button type="button" className="btn-primary w-full text-lg sm:w-auto sm:min-w-44" disabled={starting} onClick={start}>
                <IconPlay className="h-4 w-4" /> {t("startGame")}
              </button>
              <PlayCost today={creditDay} />
              {startError && (
                <p role="alert" className="text-sm font-bold text-red-200">
                  {startError}
                </p>
              )}
            </div>
          }
        >
          {maxPlayers > minPlayers && <PlayerCountPicker value={players} onChange={setPlayers} min={minPlayers} max={maxPlayers} />}
          {def.blindLevels && <BlindPicker levels={def.blindLevels} value={bigBlind} onChange={setBigBlind} />}
        </StartScreen>
      )}

      {phase === "ad" && <AdGate onDone={() => start()} onLater={() => go("start")} />}

      {phase === "playing" && current && (
        <DrillPause.Provider value={pauseClock}>
          <StatusBar score={score} remaining={timer.remaining} streak={streak} />
          {milestone !== null && <StreakBanner key={milestone} streak={milestone} />}
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          <div ref={questionRef} tabIndex={-1} data-first={current.n === 1 || undefined} className="scroll-mb-28 outline-none">
          {explain ? (
            <AutoExplain.Provider value>
              <ExplainNext.Provider value={nextQuestion}>
                <ui.Review key={`r${current.n}`} spec={spec} q={current.q} a={current.a} />
              </ExplainNext.Provider>
            </AutoExplain.Provider>
          ) : (
            <ui.Play key={current.n} spec={spec} q={current.q} a={current.a} onChange={answer} />
          )}
          </div>
          {waiting && (
            <div className="sticky bottom-0 z-30 -mx-3 mt-3 flex gap-2 border-t border-white/10 bg-felt-950/85 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border">
              <button type="button" className="btn-ghost flex-1" onClick={() => setExplain((e) => !e)}>
                {t(explain ? "backToTable" : "showExplain")}
              </button>
              <button type="button" className="btn-primary flex-[1.4]" onClick={nextQuestion} autoFocus>
                {t("nextQuestion")} <IconChevron className="h-4 w-4" />
              </button>
            </div>
          )}
        </DrillPause.Provider>
      )}

      {phase === "over" && (
        <GameOverPanel
          score={score}
          attempts={total}
          highScore={record?.best[players] ?? 0}
          isNewHigh={isNewBest}
          onPlayAgain={() => start()}
          busy={starting}
          onReview={() => openReview(Math.max(0, results.indexOf(false)))}
        >
          {rewards && <ResultRewards score={score} total={total} before={rewards.before} after={rewards.after} />}
          <CreditsGained n={creditsGained} />
          <RewardedAdButton quiet />
          {total > 0 && today && (
            <ShareResult
              eyebrow={common ? t("appTitle") : spec.name[lang]}
              title={drillName}
              score={score}
              total={total}
              facts={[
                { label: t("accuracy"), value: `${Math.round((score / total) * 100)}%` },
                { label: t("bestStreak"), value: String(bestStreak) },
              ]}
              date={today}
              path={`/games/${variant}/${drill}/`}
              event={[variant, drill]}
            />
          )}
          {results.length > 0 && (
            <div className="w-full">
              <p className="eyebrow mb-1.5">
                {t("resultsByQuestion")}
                {bestStreak >= 2 && <span className="ml-2 text-gold-200">· {t("bestStreak")} {bestStreak}</span>}
              </p>
              <ol className="flex flex-wrap justify-center gap-1.5">
                {results.map((ok, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => openReview(i)}
                      aria-label={`${t("question")} ${i + 1}: ${t(ok ? "correctTitle" : "wrongTitle")}`}
                      className={`tabular flex h-11 w-11 items-center justify-center rounded-lg text-sm font-extrabold transition active:scale-95 ${
                        ok ? "bg-win/20 text-win ring-1 ring-win/40" : "bg-lose/25 text-red-200 ring-1 ring-lose/50"
                      }`}
                    >
                      {i + 1}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <MissedTags drill={drill} answers={tags} />
          <AdBanner />
        </GameOverPanel>
      )}

      {phase === "review" && reviewed && (
        <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")}>
          <ui.Review key={reviewed.n} spec={spec} q={reviewed.q} a={reviewed.a} />
          <p className="text-center text-xs text-white/60">
            {t("seed")} <span className="tabular font-mono">{seed}</span> · {t("question")} {reviewed.n}{maxPlayers > minPlayers ? ` · ${t("playersN").replace("{n}", String(players))}` : ""}
          </p>
        </ReviewNav>
      )}
    </PageShell>
  );
}
