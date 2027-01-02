"use client";

import { isCommonDrill } from "@/lib/groups";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { useSettings, useRecord, useHouseRules } from "@/stores/settings";
import { decodeShortDeck, encodeShortDeck, isDefaultRules, resolveHouseRules, type HouseRules } from "@/poker/rules/houseRules";
import { useCountdown } from "@/lib/useCountdown";
import { playSound } from "@/lib/sound";
import { hasSeen, markSeen } from "@/lib/seen";
import { useBackGuard } from "@/lib/useBackGuard";
import { fill } from "@/i18n/fill";
import { focusedKey } from "@/drills/focus";
import { loadRound, replay, saveRound } from "@/drills/savedRound";
import { track } from "@/lib/analytics";
import { createRng, randomSeed } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor, parseSeed } from "@/drills/registry";
import { BlindPicker, PageShell, PlayerCountPicker, StartScreen, StatusBar, StreakBanner } from "../Shell";
import { FirstHint } from "../FirstHint";
import { RuleButton } from "../RuleButton";
import { ResumeCard } from "../ResumeCard";
import { Switch } from "../Switch";
import { COSTS } from "@/credits/catalog";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { table3DReady } from "../quiz/keeper";
import { GameOverPanel } from "../GameOver";
import { ReviewNav } from "../ReviewNav";
import { ShareResult } from "../ShareResult";
import { usePreloadDeck } from "../PlayingCard";
import { IconPlay } from "../Icons";
import { DRILL_ICONS } from "../drillIcons";
import { DrillPause, usePauseHolders } from "@/lib/drillPause";
import { focusOf, MissedTags, useTagLabel } from "../Weakness";
import { progressNow, ResultRewards } from "../Progress";
import { newBadges, rankFor, STREAK_MILESTONES, type ProgressStats } from "@/stores/progress";
import { lately } from "@/stats/stats";
import { useNotes } from "@/stores/notes";
import type { NoteQuestion } from "@/drills/notes/notes";
import { useToday } from "@/lib/useToday";
import { AdBanner, LockGate, PlayCost, RewardedAdButton, StartWait } from "../credits/Credits";
import { usePaidStart } from "../credits/usePaidStart";
import { useStartNow } from "../credits/useStartNow";
import { DRILL_UI } from "./index";
import { QuestionArea } from "./QuestionArea";

type Phase = "start" | "playing" | "over" | "review";
/** A right answer stays on screen this long before the next question; a wrong one waits for "next". */
const FEEDBACK_MS = 900;
/** A round without the clock: about as many questions as a quick dealer answers in 60 seconds. */
const UNTIMED_QUESTIONS = 10;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the runner is generic over each drill's own types
type Played = { n: number; /** What deals it again. */ key: string; q: any; a: any };
/** What deals the questions of a round, besides its seed. */
type Setup = { players: number; bigBlind: number | null; rules: HouseRules; focus: string | null };

/**
 * Common shell for every drill (DrillRunner, plan/02-architecture.md §4): setup, 60 s timer (or none),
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

  const name = `${variant}/${drill}`;
  const record = useRecord(variant, drill);
  const submitResult = useSettings((s) => s.submitResult);

  const [players, setPlayers] = useState(Math.max(minPlayers, Math.min(4, maxPlayers)));
  // Drills with blind levels: the big blind picked on the start screen (null = random).
  const [bigBlind, setBigBlind] = useState<number | null>(null);
  // A type of question to practise more, from the records or the last result.
  const [focus, setFocus] = useState<string | null>(null);
  const tagLabel = useTagLabel();
  // The address is read: a round that starts by itself waits for what it asks for.
  const [read, setRead] = useState(false);
  // Without the clock: as picked, and as the round on the table was started.
  const untimed = useSettings((s) => s.untimed);
  const setUntimed = useSettings((s) => s.setUntimed);
  const [slow, setSlow] = useState(false);
  // A missed question waits (clock stopped) until "next"; replays of the betting stop the clock too.
  const [waiting, setWaiting] = useState(false);
  const [explain, setExplain] = useState(false);
  // The first time, how it works is shown over the table, with the clock stopped.
  const [hint, setHint] = useState(false);
  const [replaying, pauseClock] = usePauseHolders();
  // Read out every verdict through one live region that is always on the page (screen readers skip
  // regions inserted with their text already in them).
  const [announce, setAnnounce] = useState("");
  const [phase, setPhase] = useState<Phase>("start");
  const [seed, setSeed] = useState<string | null>(null);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [isNewBest, setIsNewBest] = useState(false);
  // Progress around saving the result: experience, rank and badges gained by this game.
  const [rewards, setRewards] = useState<{ before: ProgressStats; after: ProgressStats } | null>(null);
  // The plays before this one, to set its accuracy against.
  const [earlier, setEarlier] = useState<ReturnType<typeof lately> | null>(null);
  // A streak milestone banner (3, 5, 10 … in a row), cleared after a moment.
  const [milestone, setMilestone] = useState<number | null>(null);
  // With credits on, each round is paid when it starts: pass, today's free rounds, then credits.
  const today = useToday();
  const sink = untimed ? "untimed" : "play";
  const { creditDay, gate, access, short, starting, startError, begin } = usePaidStart({ sink });
  // Paid in credits: the kind of round is settled, the clock can't be switched any more.
  const [settled, setSettled] = useState(false);
  const milestoneRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [resuming, setResuming] = useState(false);
  const [no3d, setNo3d] = useState(false);
  const phaseRef = useRef<Phase>("start");
  const nextRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const urlSeed = useRef<string | null>(null);
  // House rules: the saved options, unless a shared link names its own (?sd=10).
  const savedRules = useHouseRules();
  const urlRules = useRef<HouseRules | null>(null);
  const rulesRef = useRef<HouseRules>(savedRules);
  // The same rules for rendering (refs can't be read there): ruling reports name them.
  const [gameRules, setGameRules] = useState<HouseRules>(savedRules);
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
    const asked = Number(params.get("players"));
    const n = asked || Math.max(minPlayers, Math.min(maxPlayers, useSettings.getState().players.drill ?? 0));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after hydration
    if (Number.isInteger(n) && n >= minPlayers && n <= maxPlayers && (asked || useSettings.getState().players.drill)) setPlayers(n);
    setRead(true);
    setFocus(ui.tag ? focusOf(drill, params.get("focus")) : null);
    const bb = Number(params.get("bb"));
    if (def.blindLevels?.some((b) => b.big === bb)) setBigBlind(bb);
  }, [minPlayers, maxPlayers, def, ui, drill]);

  const question = (s: string, n: number, setup: Setup = { players, bigBlind, rules: rulesRef.current, focus }): Played => {
    const deal = (key: string) => def.generate(spec, createRng(key), { players: setup.players, rules: setup.rules, bigBlind: setup.bigBlind ?? undefined });
    const key = setup.focus ? focusedKey(s, n, (k) => ui.tag?.(deal(k)) === setup.focus) : `${s}:${n}`;
    const q = deal(key);
    return { n, key, q, a: ui.begin(q) };
  };
  const isRight = (p: Played) => ui.points(p.q, p.a) === ui.possible(p.q);

  /** The round left unfinished here, with its questions dealt again. */
  const loadSaved = () => {
    const round = loadRound(name);
    const kept = round?.setup;
    if (!round || !kept || kept.players < minPlayers || kept.players > maxPlayers) return null;
    const sd = decodeShortDeck(kept.sd ?? null);
    const setup: Setup = { players: kept.players, bigBlind: kept.bigBlind, rules: resolveHouseRules(sd ? { shortDeck: sd } : {}), focus: ui.tag ? focusOf(drill, kept.focus) : null };
    const log = replay(round.answers, (i) => question(round.seed, i + 1, setup), (p) => (ui.isDone(p.q, p.a) ? isRight(p) : null));
    return log && { seed: round.seed, setup, log, untimed: kept.untimed, remaining: kept.remaining };
  };
  const [saved, setSaved] = useState<ReturnType<typeof loadSaved>>(null);
  const lookForSaved = useEffectEvent(() => setSaved(loadSaved()));
  // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the storage after hydration
  useEffect(() => lookForSaved(), []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const tally = (entries: readonly Played[]) => {
    const results = entries.map(isRight);
    const streaks = results.reduce<number[]>((acc, ok) => [...acc, ok ? (acc.at(-1) ?? 0) + 1 : 0], []);
    return {
      score: entries.reduce((s, p) => s + ui.points(p.q, p.a), 0),
      total: entries.reduce((s, p) => s + ui.possible(p.q), 0),
      // Question types for the weakness analysis (drills that tag their questions).
      tags: entries.flatMap((p, i) => {
        const tag = ui.tag?.(p.q);
        return tag ? [{ tag, correct: results[i] }] : [];
      }),
      results,
      streak: streaks.at(-1) ?? 0,
      bestStreak: Math.max(0, ...streaks),
    };
  };
  const { score, total, tags, results, streak, bestStreak } = tally(log);

  const finish = (entries: readonly Played[], seats: number, { unranked, focused }: { unranked: boolean; focused: boolean }) => {
    go("over");
    saveRound(name, null);
    setMilestone(null);
    setWaiting(false);
    setExplain(false);
    const r = tally(entries);
    const before = progressNow();
    setEarlier(focused ? null : lately(record));
    const newBest = submitResult(variant, drill, { players: seats, score: r.score, total: r.total, tags: r.tags, streak: r.bestStreak, questions: entries.length, unranked, focused });
    const after = progressNow();
    setIsNewBest(newBest);
    setRewards({ before, after });
    if (newBest || rankFor(after.xp).index > rankFor(before.xp).index || newBadges(before, after).length > 0) setTimeout(() => playSound("fanfare"), 250);
    track("drill-finish", variant, drill);
  };

  // useCountdown keeps the latest callback, so this sees the final score.
  const timer = useCountdown(phase === "playing" && !slow && !waiting && !replaying && !hint, () => finish(log, players, { unranked: focus !== null, focused: focus !== null }));

  /** House rules in a link or a saved round: only where they are not the default. */
  const sdOf = (rules: HouseRules) => (spec.high === "shortDeck" && !isDefaultRules(rules) ? encodeShortDeck(rules.shortDeck) : undefined);

  // Kept after every answer and every second.
  useEffect(() => {
    if (phase !== "playing" || phaseRef.current !== "playing" || !seed) return;
    saveRound(name, {
      seed,
      answers: log.map((p) => ({ a: p.a, right: ui.points(p.q, p.a) === ui.possible(p.q) })),
      setup: { players, bigBlind, sd: spec.high === "shortDeck" && !isDefaultRules(gameRules) ? encodeShortDeck(gameRules.shortDeck) : undefined, untimed: slow, focus: focus ?? undefined, remaining: timer.remaining },
    });
  }, [phase, seed, log, timer.remaining, slow, focus, players, bigBlind, gameRules, name, spec, ui]);

  /** Back to the start screen: the round waits there. */
  const leave = () => {
    clearTimeout(nextRef.current);
    setSaved(loadSaved());
    go("start");
  };
  useBackGuard(phase === "playing", leave);

  const table = (s: string, entries: Played[], noClock: boolean) => {
    setSeed(s);
    setLog(entries);
    setAnnounce("");
    setWaiting(false);
    setExplain(false);
    setIsNewBest(false);
    setRewards(null);
    setMilestone(null);
    setSlow(noClock);
    setSaved(null);
  };

  const start = async () => {
    clearTimeout(nextRef.current);
    const step = await begin(ui.table3D);
    if (step === "busy") return;
    if (step !== "ok") return go("start");
    const s = urlSeed.current ?? randomSeed();
    urlSeed.current = null; // "play again" deals a new game
    rulesRef.current = urlRules.current ?? savedRules;
    setGameRules(rulesRef.current);
    urlRules.current = null; // like the seed, a link's house rules apply to its own game only
    // Keep the address bar on this game so a copied link replays exactly what was played.
    const house = sdOf(rulesRef.current);
    const sd = house ? `&sd=${house}` : "";
    const bb = bigBlind !== null && def.blindLevels ? `&bb=${bigBlind}` : "";
    window.history.replaceState(null, "", `?seed=${s}&players=${players}${sd}${bb}${focus ? `&focus=${focus}` : ""}`);
    table(s, [], untimed);
    setSettled(access === "credit");
    setHint(!hasSeen(drill));
    setCurrent(question(s, 1));
    timer.reset();
    track("drill-start", variant, drill);
    go("playing");
  };

  /** Paid for already: it goes on with the next question. */
  const resume = async () => {
    if (!saved || resuming) return;
    setResuming(true);
    const ready = !ui.table3D || (await table3DReady());
    setResuming(false);
    setNo3d(!ready);
    if (!ready) return;
    const { setup } = saved;
    rulesRef.current = setup.rules;
    setGameRules(setup.rules);
    setPlayers(setup.players);
    setBigBlind(setup.bigBlind);
    setFocus(setup.focus);
    table(saved.seed, saved.log, saved.untimed);
    timer.reset(saved.remaining);
    // All answered, and left before the result.
    if (saved.untimed && saved.log.length >= UNTIMED_QUESTIONS) return finish(saved.log, setup.players, { unranked: true, focused: setup.focus !== null });
    setHint(false);
    setCurrent(question(saved.seed, saved.log.length + 1, setup));
    go("playing");
  };

  // A round that waits is not started over.
  const auto = useStartNow(`/games/${variant}/${drill}/`, read ? gate : "wait", start, () => loadSaved() !== null);

  /** What deals a question of this game again (the notebook, ruling reports). */
  const noteOf = (key: string, rules: HouseRules): NoteQuestion => ({
    variant,
    drill,
    seed: key,
    players,
    sd: sdOf(rules),
    bb: bigBlind ?? undefined,
  });

  const answer = (a: Played["a"]) => {
    if (!current || !seed || phaseRef.current !== "playing") return;
    const next = { ...current, a };
    setCurrent(next);
    if (!ui.isDone(next.q, a)) return;
    setLog((l) => [...l, next]);
    const right = isRight(next);
    const run = right ? streak + 1 : 0;
    const hit = (STREAK_MILESTONES as readonly number[]).includes(run) || (run > 30 && run % 10 === 0);
    playSound(hit ? "combo" : right ? "correct" : "wrong");
    if (hit) {
      setMilestone(run);
      clearTimeout(milestoneRef.current);
      milestoneRef.current = setTimeout(() => setMilestone(null), 1400);
    }
    setAnnounce(`${next.n}. ${t(right ? "correctTitle" : "wrongTitle")}`);
    if (!right) useNotes.getState().miss(noteOf(next.key, rulesRef.current));
    if (!right || slow) {
      setWaiting(true);
      return;
    }
    nextRef.current = setTimeout(() => {
      if (phaseRef.current === "playing") setCurrent(question(seed, next.n + 1));
    }, FEEDBACK_MS);
  };

  const nextQuestion = () => {
    if (!current || !seed) return;
    if (slow && log.length >= UNTIMED_QUESTIONS) return finish(log, players, { unranked: true, focused: focus !== null });
    setWaiting(false);
    setExplain(false);
    setCurrent(question(seed, current.n + 1));
  };

  const openReview = (i: number) => {
    setReviewIndex(i);
    go("review");
  };

  const common = isCommonDrill(variant, drill);
  const Icon = DRILL_ICONS[drill];
  const drillName = t(`drill_${drill}` as MessageKey);
  const best = record?.best[players] ?? 0;
  const reviewed = log[reviewIndex];
  const steps = t(`steps_${drill}` as MessageKey).split("|");
  const noteFor = (noClock: boolean) => `${t(ui.pointRule)} · ${noClock ? fill(t("untimedHowto"), { n: UNTIMED_QUESTIONS }) : t("startHowto")}`;
  const clockSwitch = (on: boolean, onChange: (on: boolean) => void) => <Switch on={on} onChange={onChange} title={t("untimed")} hint={`${fill(t("untimedHint"), { n: UNTIMED_QUESTIONS })}${CREDITS_ENABLED ? ` ${fill(t("untimedCost"), { n: COSTS.untimed })}` : ""}`} />;

  return (
    <PageShell
      title={drillName}
      game={common ? undefined : { short: spec.short, name: spec.name[lang] }}
      icon={<Icon className="h-5 w-5" />}
      onBack={phase === "playing" ? leave : phase === "review" ? () => go("over") : undefined}
      view={`${phase}:${current?.n}`}
      wide={phase === "playing"}
    >
      {phase === "start" && saved && !auto && (
        <ResumeCard
          what={[
            saved.untimed ? fill(t("savedQuestions"), { n: saved.log.length, of: UNTIMED_QUESTIONS }) : fill(t("savedSeconds"), { n: saved.remaining }),
            saved.setup.focus && tagLabel(drill, saved.setup.focus),
            maxPlayers > minPlayers && fill(t("dealSavedPlayers"), { n: saved.setup.players }),
          ].filter(Boolean).join(" · ")}
          busy={starting || resuming}
          onResume={() => void resume()}
        />
      )}

      {phase === "start" && (gate === "wait" || auto) && <StartWait />}

      {phase === "start" && gate === "locked" && !auto && <LockGate />}

      {phase === "start" && gate === "open" && !auto && (
        <StartScreen
          title={common ? drillName : `${spec.name[lang]} · ${drillName}`}
          steps={steps}
          note={noteFor(untimed)}
          highScore={untimed || focus ? undefined : best}
          actions={
            <div className="flex w-full flex-col items-center gap-1.5">
              <button type="button" className="btn-primary w-full text-lg" disabled={starting || resuming || short} onClick={start}>
                <IconPlay className="h-4 w-4" /> {t("startGame")}
              </button>
              <PlayCost today={creditDay} sink={sink} />
              {short && <p className="text-balance break-keep text-sm text-white/80">{fill(t("untimedShort"), { n: COSTS.play })}</p>}
              {(no3d || startError) && (
                <p role="alert" className="text-sm font-bold text-red-200">
                  {no3d ? t("dealNo3d") : startError}
                </p>
              )}
            </div>
          }
        >
          {maxPlayers > minPlayers && <PlayerCountPicker value={players} onChange={(n) => {
                setPlayers(n);
                useSettings.getState().setPlayers("drill", n);
              }} min={minPlayers} max={maxPlayers} />}
          {def.blindLevels && <BlindPicker levels={def.blindLevels} value={bigBlind} onChange={setBigBlind} />}
          {focus && (
            <div className="flex w-full max-w-md items-center gap-3 rounded-2xl bg-gold-400/10 px-4 py-2 text-left">
              <p className="min-w-0 flex-1">
                <span className="block font-bold">{fill(t("focusTitle"), { type: tagLabel(drill, focus) })}</span>
                <span className="block break-keep text-[13px] leading-snug text-white/75">{t("focusHint")}</span>
              </p>
              <button type="button" className="min-h-11 shrink-0 text-sm font-bold text-gold-300 underline underline-offset-4" onClick={() => setFocus(null)}>
                {t("focusOff")}
              </button>
            </div>
          )}
          {clockSwitch(untimed, setUntimed)}
          {/* A mouse means a keyboard, most likely. Seats called by position have no number. */}
          {(drill !== "showdownOrder" || spec.family === "stud") && <p className="hidden break-keep text-[13px] text-white/70 pointer-fine:block">{t("keysHint")}</p>}
          <div className="-my-2 -ml-2">
            <RuleButton q={{ variant: spec.id, drill }} />
          </div>
        </StartScreen>
      )}


      {phase === "playing" && current && (
        <DrillPause.Provider value={pauseClock}>
          <StatusBar score={score} remaining={timer.remaining} streak={streak} count={slow ? { n: current.n, of: UNTIMED_QUESTIONS } : undefined} />
          {milestone !== null && <StreakBanner key={milestone} streak={milestone} />}
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          <FirstHint
            open={hint}
            title={drillName}
            steps={steps}
            note={noteFor(slow)}
            extra={!settled && clockSwitch(slow, (on) => {
              setUntimed(on);
              setSlow(on);
            })}
            onClose={() => {
              markSeen(drill);
              setHint(false);
            }}
          >
            <QuestionArea
              id={current.n}
              ui={ui}
              spec={spec}
              q={current.q}
              a={current.a}
              first={current.n === 1}
              onAnswer={answer}
              waiting={waiting}
              explain={explain}
              onExplain={setExplain}
              onNext={nextQuestion}
              nextLabel={slow && log.length >= UNTIMED_QUESTIONS ? t("seeResult") : undefined}
              report={noteOf(current.key, gameRules)}
            />
          </FirstHint>
        </DrillPause.Provider>
      )}

      {phase === "over" && (
        <GameOverPanel
          score={score}
          attempts={total}
          highScore={record?.best[players] ?? 0}
          isNewHigh={isNewBest}
          untimed={slow || focus ? { right: results.filter(Boolean).length, questions: results.length } : undefined}
          onPlayAgain={() => start()}
          busy={starting}
          onSetup={() => go("start")}
          onReview={() => openReview(Math.max(0, results.indexOf(false)))}
        >
          {earlier && earlier.plays >= 3 && <p className="-my-1 break-keep text-sm text-white/75">{fill(t("resultBefore"), { n: earlier.plays, acc: Math.round((earlier.correct / earlier.total) * 100) })}</p>}
          <MissedTags
            drill={drill}
            answers={tags}
            disabled={starting}
            onFocus={(tag) => {
              setFocus(tag);
              go("start");
            }}
          />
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
                        ok ? "bg-win/20 text-win" : "bg-lose/25 text-red-200"
                      }`}
                    >
                      {i + 1}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {rewards && <ResultRewards score={score} total={total} before={rewards.before} after={rewards.after} />}
          <RewardedAdButton quiet />
          {total > 0 && today && !slow && !focus && (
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
          <AdBanner />
        </GameOverPanel>
      )}

      {phase === "review" && reviewed && (
        <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")} right={results} report={noteOf(reviewed.key, gameRules)}>
          <ui.Review key={reviewed.n} spec={spec} q={reviewed.q} a={reviewed.a} />
          <p className="text-center text-xs text-white/60">
            {t("seed")} <span className="tabular font-mono">{seed}</span> · {t("question")} {reviewed.n}{maxPlayers > minPlayers ? ` · ${t("playersN").replace("{n}", String(players))}` : ""}
          </p>
        </ReviewNav>
      )}
    </PageShell>
  );
}
