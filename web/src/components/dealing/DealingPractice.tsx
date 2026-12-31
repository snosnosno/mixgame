"use client";

import { useEffect, useRef, useState } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { hasSeen, markSeen } from "@/lib/seen";
import { useBackGuard } from "@/lib/useBackGuard";
import { randomSeed } from "@/poker/core/rng";
import { withPrep, type DealState } from "@/dealing/deal";
import { countReport, ROUND, type CountNote } from "@/dealing/chipWork";
import { handScore, type Note } from "@/dealing/report";
import { loadHand, saveHand, type Saved } from "@/dealing/saved";
import { DEALT, isDealt, type Dealt } from "@/dealing/games";
import { isDraw } from "@/dealing/draw";
import { isStud } from "@/dealing/stud";
import { getVariant } from "@/poker/variants/registry";
import { anyKind, dealHandSoon, paysBigAnte, SCENARIOS, type Scenario } from "@/dealing/scenario";
import { asReal } from "@/dealing/surprise";
import { useSettings } from "@/stores/settings";
import { LockGate, PlayCost, StartWait } from "../credits/Credits";
import { usePaidStart } from "../credits/usePaidStart";
import { useStartNow } from "../credits/useStartNow";
import { FirstHint } from "../FirstHint";
import { IconDealing, IconPlay } from "../Icons";
import { progressNow, type Rewards } from "../Progress";
import { Modal, PageShell, PlayerCountPicker, StartScreen } from "../Shell";
import { ChipDrill, ChipResult } from "./ChipDrill";
import { DealingTable } from "./DealingTable";
import { RealSwitch } from "./RealSwitch";
import { HandResult, type Result } from "./HandResult";

type Phase = "start" | "playing" | "over";
/** "chips": no hand, only stacks to count. */
type Kind = Scenario | "any" | "chips";
const MAX_PLAYERS = 8;
/** Hands looked through for the wanted kind before other players sit down. */
const ON_TRIES = 600;
const seatsFor = (game: Dealt) => Math.min(MAX_PLAYERS, getVariant(game).maxPlayers);
const SELECT = "h-11 min-w-48 rounded-2xl border border-white/15 bg-felt-950/60 px-4 text-center text-[17px] font-bold text-ivory transition hover:border-gold-400/50 focus-visible:outline-2 focus-visible:outline-gold-300";

/** Asked once: every 3D canvas made for the question would count against the browser's limit. */
let webgl: boolean | undefined;

/** three.js and a 3D canvas, checked before the hand is paid for. */
async function tableReady(): Promise<boolean> {
  try {
    await Promise.all([import("./scene"), import("./deskScene")]);
    webgl ??= document.createElement("canvas").getContext("webgl2") !== null;
    return webgl;
  } catch (e) {
    console.error("3D table failed to load:", e);
    return false;
  }
}

/** Dealing by hand, one paid hand at a time (plan/2026-12-26-holdem-dealing-design.md). */
export function DealingPractice() {
  const { lang, t } = useI18n();
  const [phase, setPhase] = useState<Phase>("start");
  const [game, setGame] = useState<Dealt>("nlhe");
  const [players, setPlayers] = useState(6);
  const [kind, setKind] = useState<Kind>("any");
  const [hand, setHand] = useState<{ n: number; start: DealState; resumed?: { notes: readonly Note[]; ms: number } } | null>(null);
  const [button, setButton] = useState<number | undefined>();
  /** Real table: what everybody has after the last hand. */
  const [stacks, setStacks] = useState<readonly number[] | undefined>();
  const [result, setResult] = useState<Result | null>(null);
  const [counted, setCounted] = useState<CountNote[]>([]);
  /** Chips counted before the page was left. */
  const [before, setBefore] = useState<readonly CountNote[]>([]);
  /** A hand that was left before its end. */
  const [saved, setSaved] = useState<Saved | null>(null);
  const [rewards, setRewards] = useState<Rewards | null>(null);
  const submitResult = useSettings((s) => s.submitResult);
  /** Counts the rounds, so each starts afresh. */
  const [round, setRound] = useState(0);
  const [loading, setLoading] = useState(false);
  const [no3d, setNo3d] = useState(false);
  const [noHand, setNoHand] = useState(false);
  const { creditDay, gate, starting, startError, begin } = usePaidStart();

  /** The first time, how it works is shown over the table. */
  const [hint, setHint] = useState(false);

  /** A swipe from the edge goes back by accident: the hand stays, and leaving is asked. */
  const [leaving, setLeaving] = useState(false);
  useBackGuard(phase === "playing", () => setLeaving(true));

  // The home page links straight to the chip count (?kind=chips), the page of a game to that game (?game=plo).
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search);
    const { game: last, players: seats } = useSettings.getState();
    const id = asked.get("game") ?? last;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after hydration
    if (asked.get("kind") === "chips") setKind("chips");
    if (isDealt(id)) setGame(id);
    if (seats.dealing) setPlayers(Math.min(seats.dealing, isDealt(id) ? seatsFor(id) : MAX_PLAYERS));
    setSaved(loadHand());
  }, []);

  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const hintName = kind === "chips" ? "chipCount" : "dealing";
  const deal = async () => {
    if (loading) return;
    setLoading(true);
    const ready = await tableReady();
    // Gone while the table was loading: nothing is paid.
    if (!here.current) return;
    setNo3d(!ready);
    // Dealt before it is paid for.
    const { real } = useSettings.getState();
    const make = async (which: Scenario) => {
      const spec = getVariant(game);
      const at = button !== undefined && button < players ? button : undefined;
      if (!real) return withPrep(await dealHandSoon(spec, players, which, randomSeed(), at));
      const bigAnte = paysBigAnte(spec);
      // The same players go on with what they have; if that never makes the wanted hand, others sit down.
      const on = stacks?.length === players && spec.betting !== "FL" ? await dealHandSoon(spec, players, which, randomSeed(), at, { bigAnte, stacks, tries: ON_TRIES }).catch(() => null) : null;
      return asReal(withPrep(on ?? (await dealHandSoon(spec, players, which, randomSeed(), at, { bigAnte }))));
    };
    const start = !ready || kind === "chips" ? null : await make(kind === "any" ? anyKind(Math.random) : kind).catch((e: unknown) => console.error("No hand could be dealt:", e));
    if (!here.current) return;
    setLoading(false);
    setNoHand(start === undefined);
    if (!ready || start === undefined) return setPhase("start");
    const step = await begin();
    if (step === "busy") return;
    if (step !== "ok") return setPhase("start");
    setRound(round + 1);
    track("dealing-start");
    // From here on it is paid for.
    saveHand(start ? { game, kind, state: start, notes: [], ms: 0 } : { counted: [] });
    setSaved(null);
    setBefore([]);
    if (start) setHand({ n: round + 1, start });
    setHint(!hasSeen(hintName));
    setPhase("playing");
  };
  // A hand that waits is not dealt over.
  const auto = useStartNow("/dealing/", gate, deal, () => loadHand() !== null);

  /** Paid for already: it goes on where it was left. */
  const resume = async () => {
    if (loading || !saved) return;
    setLoading(true);
    const ready = await tableReady();
    if (!here.current) return;
    setLoading(false);
    setNo3d(!ready);
    if (!ready) return;
    setSaved(null);
    if ("counted" in saved) {
      setKind("chips");
      // All counted, and left before the result.
      if (saved.counted.length === ROUND) return finishCount([...saved.counted]);
      setBefore(saved.counted);
    } else {
      setGame(saved.game);
      setPlayers(saved.state.players);
      setKind(([...SCENARIOS, "any"] as const).find((k) => k === saved.kind) ?? "any");
      setHand({ n: round + 1, start: saved.state, resumed: { notes: saved.notes, ms: saved.ms } });
    }
    setRound(round + 1);
    setPhase("playing");
  };
  /** Back to the start screen; the hand waits there. */
  const leave = () => {
    setSaved(loadHand());
    setPhase("start");
  };

  const over = (drill: "dealing" | "chipCount", at: number, { score, total }: { score: number; total: number }) => {
    saveHand(null);
    const old = progressNow();
    // Chips are counted the same way in every game.
    submitResult(drill === "chipCount" ? "nlhe" : game, drill, { players: at, score, total, questions: total });
    setRewards({ score, total, before: old, after: progressNow() });
    track("dealing-finish");
    setPhase("over");
  };
  const finish = (r: Result, end: DealState) => {
    // Stud has no button: the last one stays where it is for the next game.
    if (!isStud(r.spec)) setButton(end.button);
    // Limit games change their stakes with every hand, and the stacks with them.
    if (r.spec.betting !== "FL") setStacks(r.real ? end.stacks : undefined);
    setResult(r);
    if (r.byHand) return over("dealing", players, handScore(r.stages));
    // Dealt by the app from end to end: nothing to keep, nothing earned.
    saveHand(null);
    setRewards(null);
    track("dealing-finish");
    setPhase("over");
  };
  const finishCount = (notes: CountNote[]) => {
    setCounted(notes);
    const { right, all } = countReport(notes);
    over("chipCount", 1, { score: right, total: all });
  };

  // Another table: the button starts anywhere. Two players cannot make a side pot.
  const seat = (n: number) => {
    setPlayers(n);
    useSettings.getState().setPlayers("dealing", n);
    setButton(undefined);
    setStacks(undefined);
    if (n < 3 && kind === "sidePot") setKind("any");
  };
  const play = (id: Dealt) => {
    setGame(id);
    useSettings.getState().setGame(id);
    if (players > seatsFor(id)) seat(seatsFor(id));
  };
  const kinds: readonly Kind[] = ["any", "chips", ...SCENARIOS.filter((k) => players > 2 || k !== "sidePot")];
  const busy = starting || loading;
  const steps = kind === "chips" ? [] : t("steps_dealing").split("|");
  const note = t(kind === "chips" ? "chipIntro" : isStud(getVariant(game)) ? "dealIntroStud" : isDraw(getVariant(game)) ? "dealIntroDraw" : "dealIntro");

  return (
    <PageShell title={t("dealing")} wide={phase === "playing"} view={phase} onBack={phase === "playing" ? leave : undefined}>
      {phase === "start" && saved && (
        <section aria-label={t("dealSaved")} className="panel mx-auto mb-4 flex w-full max-w-md flex-col items-center gap-2 p-4 text-center">
          <p className="font-bold">
            {t("dealSaved")}: {"counted" in saved ? `${t("dealKind_chips")} ${saved.counted.length}/${ROUND}` : `${getVariant(saved.game).name[lang]} · ${fill(t("dealSavedPlayers"), { n: saved.state.players })}`}
          </p>
          <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void resume()}>
            <IconPlay className="h-4 w-4" /> {t("dealResume")}
          </button>
          <p className="break-keep text-sm text-white/75">{t("dealSavedNote")}</p>
        </section>
      )}
      {phase === "start" && (gate === "wait" || auto) && <StartWait />}
      {phase === "start" && gate === "locked" && !auto && <LockGate />}
      {phase === "start" && gate === "open" && !auto && (
        <StartScreen
          icon={<IconDealing className="h-9 w-9" />}
          title={t("dealing")}
          steps={steps}
          note={note}
          actions={
            <div className="flex w-full flex-col items-center gap-1.5">
              <button type="button" className="btn-primary w-full text-lg sm:w-auto sm:min-w-44" disabled={busy} onClick={() => void deal()}>
                <IconPlay className="h-4 w-4" /> {t("startGame")}
              </button>
              <PlayCost today={creditDay} />
              {(no3d || noHand || startError) && (
                <p role="alert" className="text-sm font-bold text-red-200">
                  {no3d ? t("dealNo3d") : noHand ? t("dealNoHand") : startError}
                </p>
              )}
            </div>
          }
        >
          {/* The hand being started keeps the setup it was started with. */}
          <fieldset disabled={busy} className="flex flex-col items-center gap-5">
            {kind !== "chips" && DEALT.length > 1 && (
              <label className="flex flex-col items-center gap-2.5">
                <span className="eyebrow">{t("dealGame")}</span>
                <select value={game} onChange={(e) => play(e.target.value as Dealt)} className={SELECT}>
                  {DEALT.map((id) => (
                    <option key={id} value={id} className="bg-felt-950 text-ivory">
                      {getVariant(id).name[lang]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind !== "chips" && <PlayerCountPicker value={players} onChange={seat} max={seatsFor(game)} />}
            <label className="flex flex-col items-center gap-2.5">
              <span className="eyebrow">{t("dealKind")}</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={SELECT}>
                {kinds.map((k) => (
                  <option key={k} value={k} className="bg-felt-950 text-ivory">
                    {t(`dealKind_${k}`)}
                  </option>
                ))}
              </select>
            </label>
            {kind !== "chips" && <RealSwitch />}
          </fieldset>
        </StartScreen>
      )}
      {phase === "playing" && (
        <FirstHint
          open={hint}
          title={t(kind === "chips" ? "dealKind_chips" : "dealing")}
          steps={steps}
          note={note}
          onClose={() => {
            markSeen(hintName);
            setHint(false);
          }}
        >
          {kind === "chips" && <ChipDrill key={round} before={before} onMove={(notes) => saveHand({ counted: notes })} onEnd={finishCount} />}
          {kind !== "chips" && hand && <DealingTable key={hand.n} start={hand.start} resumed={hand.resumed} onMove={(state, notes, ms) => saveHand({ game, kind, state, notes, ms })} onEnd={finish} />}
        </FirstHint>
      )}
      <Modal
        open={leaving && phase === "playing"}
        title={t("dealLeaveTitle")}
        onClose={() => setLeaving(false)}
        actions={
          <>
            <button
              type="button"
              className="h-11 rounded-2xl px-4 font-bold text-felt-950/75 hover:bg-felt-950/5"
              onClick={() => {
                setLeaving(false);
                leave();
              }}
            >
              {t("dealLeave")}
            </button>
            <button type="button" autoFocus className="btn-primary min-w-24" onClick={() => setLeaving(false)}>
              {t("dealStay")}
            </button>
          </>
        }
      >
        <p className="break-keep">{t("dealLeaveText")}</p>
      </Modal>
      {phase === "over" && kind === "chips" && <ChipResult notes={counted} rewards={rewards} busy={busy} onNew={() => void deal()} onSetup={() => setPhase("start")} />}
      {phase === "over" && kind !== "chips" && result && <HandResult result={result} rewards={rewards} busy={busy} onNew={() => void deal()} onSetup={() => setPhase("start")} />}
    </PageShell>
  );
}
