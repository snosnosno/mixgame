"use client";

import { useEffect, useRef, useState } from "react";
import { dealPLO, describeCards, type Deal } from "@/lib/game/cards";
import { evaluateHighWinners, evaluateLowWinners, type HighResult, type LowResult } from "@/lib/game/plo";
import { describeLow } from "@/lib/game/lowHand";
import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";
import { useCountdown } from "@/lib/useCountdown";
import { useCardWidths } from "@/lib/useCardWidth";
import { playSound } from "@/lib/sound";
import { Modal, PageShell, PlayerCountPicker, StartScreen, StatusBar } from "../Shell";
import { Badge, Board, PlayerTile, type TileState } from "../Table";
import { IconHiLow, IconInfo, IconPlay } from "../Icons";
import { GameOverPanel } from "../GameOver";
import { usePreloadDeck } from "../PlayingCard";
import { ReviewNav } from "../ReviewNav";

type Stage = "high" | "low" | "done";

interface Round extends Deal {
  high: HighResult;
  low: LowResult;
  highPick: number | null;
  lowPicks: number[];
  stage: Stage;
  highCorrect: boolean;
  lowCorrect: boolean | null; // null = no low this round
}

type Phase = "start" | "playing" | "over" | "review";
const FEEDBACK_MS = 1400;

function newRound(players: number): Round {
  const deal = dealPLO(players);
  return {
    ...deal,
    high: evaluateHighWinners(deal.hands, deal.board),
    low: evaluateLowWinners(deal.hands, deal.board),
    highPick: null,
    lowPicks: [],
    stage: "high",
    highCorrect: false,
    lowCorrect: null,
  };
}

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

export function HiLowGame() {
  const { t, describeHigh } = useI18n();
  const widths = useCardWidths();
  usePreloadDeck();
  const highScores = useSettings((s) => s.highScores.hilo);
  const submitScore = useSettings((s) => s.submitScore);

  const [players, setPlayers] = useState(3);
  const [phase, setPhase] = useState<Phase>("start");
  const [round, setRound] = useState<Round | null>(null);
  const [log, setLog] = useState<Round[]>([]);
  const [score, setScore] = useState(0);
  const [isNewHigh, setIsNewHigh] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [rulesOpen, setRulesOpen] = useState(false);
  const phaseRef = useRef<Phase>("start");
  // Pending "deal the next round" timer; cleared on restart/unmount so an old game can't touch a new one.
  const nextRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(nextRef.current), []);
  const scoreRef = useRef(0);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const timer = useCountdown(phase === "playing", () => {
    go("over");
    setIsNewHigh(submitScore("hilo", players, scoreRef.current));
  });

  const start = () => {
    clearTimeout(nextRef.current);
    scoreRef.current = 0;
    setScore(0);
    setLog([]);
    setIsNewHigh(false);
    setRound(newRound(players));
    timer.reset();
    go("playing");
  };

  const addPoint = () => {
    scoreRef.current += 1;
    setScore(scoreRef.current);
  };

  const finish = (r: Round) => {
    const done = { ...r, stage: "done" as const };
    setRound(done);
    setLog((l) => [...l, done]);
    playSound(done.highCorrect && done.lowCorrect !== false ? "correct" : "wrong");
    nextRef.current = setTimeout(() => {
      if (phaseRef.current === "playing") setRound(newRound(players));
    }, FEEDBACK_MS);
  };

  const pick = (i: number) => {
    if (!round || phaseRef.current !== "playing") return;
    if (round.stage === "high") {
      const highCorrect = round.high.winners.includes(i);
      if (highCorrect) addPoint();
      const next = { ...round, highPick: i, highCorrect };
      if (round.low.winners.length === 0) finish({ ...next, lowCorrect: null });
      else setRound({ ...next, stage: "low" });
      return;
    }
    if (round.stage === "low") {
      const lowPicks = round.lowPicks.includes(i) ? round.lowPicks.filter((x) => x !== i) : [...round.lowPicks, i];
      const anyWrong = lowPicks.some((x) => !round.low.winners.includes(x));
      if (anyWrong) {
        finish({ ...round, lowPicks, lowCorrect: false });
      } else if (sameSet(lowPicks, round.low.winners)) {
        addPoint();
        finish({ ...round, lowPicks, lowCorrect: true });
      } else {
        setRound({ ...round, lowPicks });
      }
    }
  };

  const tileState = (r: Round, i: number): TileState => {
    if (r.stage === "high") return "idle";
    const pickedHigh = r.highPick === i;
    const pickedLow = r.lowPicks.includes(i);
    if (r.stage === "low") {
      if (pickedLow) return "low";
      if (pickedHigh) return r.highCorrect ? "correct" : "wrong";
      return "idle";
    }
    if (pickedHigh || pickedLow) {
      const wrong = (pickedHigh && !r.highCorrect) || (pickedLow && !r.low.winners.includes(i));
      return wrong ? "wrong" : "correct";
    }
    return r.high.winners.includes(i) || r.low.winners.includes(i) ? "answer" : "idle";
  };

  const players_ = (idx: number[]) => idx.map((w) => `${t("player")} ${w + 1}`).join(", ");

  const renderRound = (r: Round, interactive: boolean, showAll: boolean) => {
    const done = r.stage === "done";
    return (
      <>
        <Board cards={r.board} width={widths.board} deal={interactive && r.stage === "high"} />
        <div className="grid grid-cols-2 gap-3">
          {r.hands.map((hand, i) => {
            const isHigh = r.high.winners.includes(i);
            const isLow = r.low.winners.includes(i);
            const low = r.low.perPlayer[i];
            const show = done && (showAll || isHigh || isLow);
            return (
              <PlayerTile
                key={hand.join()}
                index={i}
                cards={hand}
                width={widths.hand}
                state={tileState(r, i)}
                badge={
                  done && (
                    <>
                      {isHigh && <Badge tone="gold">HI</Badge>}
                      {isLow && <Badge tone="sky">LO</Badge>}
                    </>
                  )
                }
                caption={
                  show && (
                    <>
                      <span className="block"><b className="mr-1 text-gold-300">HI</b>{describeHigh(r.high.perPlayer[i])}</span>
                      <span className="block"><b className="mr-1 text-low">LO</b>{low ? `${describeLow(low)} (${describeCards(low.cards)})` : "-"}</span>
                    </>
                  )
                }
                onClick={interactive && !done ? () => pick(i) : undefined}
              />
            );
          })}
        </div>
      </>
    );
  };

  const prompt = (r: Round) => {
    if (r.stage === "high")
      return (
        <p className="flex items-center justify-center gap-2 py-3 text-sm font-bold text-gold-300">
          <Badge tone="gold">HI</Badge> {t("selectHigh")}
        </p>
      );
    if (r.stage === "low")
      return (
        <div className="space-y-1.5 py-2 text-center text-sm">
          <p className={`font-semibold ${r.highCorrect ? "text-win" : "text-lose"}`}>
            HI {r.highCorrect ? "✓" : `✗ (${t("correctAnswerIs")}: ${players_(r.high.winners)})`}
          </p>
          <p className="flex items-center justify-center gap-2 font-bold text-low">
            <Badge tone="sky">LO</Badge> {r.lowPicks.length > 0 ? t("lowCorrectMore") : t("selectLow")}
          </p>
        </div>
      );
    return null;
  };

  const result = (r: Round) => (
    <div key={`${log.length}-${r.board.join()}`} role="status" className="panel animate-fade-up space-y-1 px-4 py-3 text-center text-sm">
      <p className={r.highCorrect ? "text-win" : "text-lose"}>
        <b>HI {r.highCorrect ? "✓" : "✗"}</b> {players_(r.high.winners)}
        {r.high.winners.length > 1 && ` (${t("split")})`} · {describeHigh(r.high.best)}
      </p>
      <p className={r.lowCorrect === null ? "text-white/80" : r.lowCorrect ? "text-win" : "text-lose"}>
        <b>LO {r.lowCorrect === null ? "" : r.lowCorrect ? "✓" : "✗"}</b>{" "}
        {r.low.best
          ? `${players_(r.low.winners)}${r.low.winners.length > 1 ? ` (${t("split")})` : ""} · ${describeLow(r.low.best)}`
          : t("noLow")}
      </p>
    </div>
  );

  const possiblePoints = log.reduce((n, r) => n + (r.lowCorrect === null ? 1 : 2), 0);

  return (
    <PageShell
      title={t("hiLowBoardReading")}
      icon={<IconHiLow className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? () => go(phase === "review" ? "over" : "start") : undefined}
    >
      {phase === "start" && (
        <StartScreen
          icon={<IconHiLow className="h-9 w-9" />}
          title={t("hiLowBoardReading")}
          description={`${t("hiLowBoardReadingDescription")} ${t("roundPointRule")}`}
          highScore={highScores[players] ?? 0}
          actions={
            <>
              <button type="button" className="btn-primary text-lg sm:min-w-44" onClick={start}>
                <IconPlay className="h-4 w-4" /> {t("startGame")}
              </button>
              <button type="button" className="btn-ghost" onClick={() => setRulesOpen(true)}>
                <IconInfo className="h-4 w-4" /> {t("hiLowRuleTitle")}
              </button>
            </>
          }
        >
          <PlayerCountPicker value={players} onChange={setPlayers} />
        </StartScreen>
      )}

      {phase === "playing" && round && (
        <>
          <StatusBar score={score} remaining={timer.remaining} />
          {renderRound(round, true, false)}
          <div className="mt-3">{round.stage === "done" ? result(round) : prompt(round)}</div>
        </>
      )}

      {phase === "over" && (
        <GameOverPanel
          score={score}
          attempts={possiblePoints}
          highScore={highScores[players] ?? 0}
          isNewHigh={isNewHigh}
          onPlayAgain={start}
          onReview={() => {
            setReviewIndex(log.length - 1);
            go("review");
          }}
        />
      )}

      {phase === "review" && log[reviewIndex] && (
        <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")}>
          {renderRound(log[reviewIndex], false, true)}
          {result(log[reviewIndex])}
        </ReviewNav>
      )}

      <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title={t("hiLowRuleTitle")}>
        <p>{t("hiLowRuleDescription")}</p>
        <p className="mt-3 font-bold">{t("roundPointRule")}</p>
      </Modal>
    </PageShell>
  );
}
