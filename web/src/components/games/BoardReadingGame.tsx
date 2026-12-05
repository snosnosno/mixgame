"use client";

import { useEffect, useRef, useState } from "react";
import { dealPLO, type Deal } from "@/lib/game/cards";
import { evaluateHighWinners, type HighResult } from "@/lib/game/plo";
import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";
import { useCountdown } from "@/lib/useCountdown";
import { useCardWidths } from "@/lib/useCardWidth";
import { playSound } from "@/lib/sound";
import { PageShell, PlayerCountPicker, StartScreen, StatusBar } from "../Shell";
import { Board, Feedback, PlayerTile, type TileState } from "../Table";
import { IconBoardReading, IconCrown, IconInfo, IconPlay } from "../Icons";
import { GameOverPanel } from "../GameOver";
import { usePreloadDeck } from "../PlayingCard";
import { BoardReadingGuide } from "../BoardReadingGuide";
import { ReviewNav } from "../ReviewNav";

interface Round extends Deal {
  result: HighResult;
  picked: number | null;
}

type Phase = "start" | "playing" | "over" | "review";

const FEEDBACK_MS = 1200;

function newRound(players: number): Round {
  const deal = dealPLO(players);
  return { ...deal, result: evaluateHighWinners(deal.hands, deal.board), picked: null };
}

export function BoardReadingGame() {
  const { t, describeHigh } = useI18n();
  const widths = useCardWidths();
  usePreloadDeck();
  const highScores = useSettings((s) => s.highScores.board);
  const submitScore = useSettings((s) => s.submitScore);

  const [players, setPlayers] = useState(3);
  const [phase, setPhase] = useState<Phase>("start");
  const [round, setRound] = useState<Round | null>(null);
  const [log, setLog] = useState<Round[]>([]);
  const [score, setScore] = useState(0);
  const [isNewHigh, setIsNewHigh] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const phaseRef = useRef<Phase>("start");
  // Pending "deal the next round" timer; cleared on restart/unmount so an old game can't touch a new one.
  const nextRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(nextRef.current), []);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const scoreRef = useRef(0);
  const timer = useCountdown(phase === "playing", () => {
    go("over");
    setIsNewHigh(submitScore("board", players, scoreRef.current));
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

  const pick = (i: number) => {
    if (!round || round.picked !== null || phaseRef.current !== "playing") return;
    const correct = round.result.winners.includes(i);
    const done = { ...round, picked: i };
    setRound(done);
    setLog((l) => [...l, done]);
    playSound(correct ? "correct" : "wrong");
    if (correct) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
    }
    nextRef.current = setTimeout(() => {
      if (phaseRef.current === "playing") setRound(newRound(players));
    }, FEEDBACK_MS);
  };

  const tileState = (r: Round, i: number): TileState => {
    if (r.picked === null) return "idle";
    const isWinner = r.result.winners.includes(i);
    if (i === r.picked) return isWinner ? "correct" : "wrong";
    return isWinner ? "answer" : "idle";
  };

  const renderRound = (r: Round, interactive: boolean, showAll: boolean) => {
    const answered = r.picked !== null;
    const winCards = answered ? r.result.best.cards : undefined;
    return (
      <>
        <Board cards={r.board} width={widths.board} highlightCards={winCards} deal={interactive && !answered} />
        <div className="grid grid-cols-2 gap-3">
          {r.hands.map((hand, i) => {
            const isWinner = r.result.winners.includes(i);
            const showCaption = answered && (showAll || isWinner);
            return (
              <PlayerTile
                key={hand.join()}
                index={i}
                cards={hand}
                width={widths.hand}
                state={tileState(r, i)}
                badge={answered && isWinner ? <IconCrown className="h-4 w-4 text-gold-300" /> : null}
                caption={showCaption ? describeHigh(r.result.perPlayer[i]) : undefined}
                highlightCards={answered && isWinner ? winCards : undefined}
                onClick={interactive ? () => pick(i) : undefined}
                disabled={answered}
              />
            );
          })}
        </div>
      </>
    );
  };

  const feedback = (r: Round) => {
    if (r.picked === null) return <p className="py-3 text-center text-sm font-medium text-white/60">{t("tapWinner")}</p>;
    const correct = r.result.winners.includes(r.picked);
    const split = r.result.winners.length > 1;
    return (
      <Feedback key={log.length} tone={correct ? "win" : "lose"} title={correct ? t("correctTitle") : t("wrongTitle")}>
        {!correct && `${t("correctAnswerIs")}: ${r.result.winners.map((w) => `${t("player")} ${w + 1}`).join(", ")} · `}
        {split && `${t("split")} · `}
        {describeHigh(r.result.best)}
      </Feedback>
    );
  };

  return (
    <PageShell
      title={t("boardReading")}
      icon={<IconBoardReading className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? () => go(phase === "review" ? "over" : "start") : undefined}
    >
      {phase === "start" && (
        <StartScreen
          icon={<IconBoardReading className="h-9 w-9" />}
          title={t("boardReading")}
          description={t("boardReadingDescription")}
          highScore={highScores[players] ?? 0}
          actions={
            <>
              <button type="button" className="btn-primary text-lg sm:min-w-44" onClick={start}>
                <IconPlay className="h-4 w-4" /> {t("startGame")}
              </button>
              <button type="button" className="btn-ghost" onClick={() => setGuideOpen(true)}>
                <IconInfo className="h-4 w-4" /> {t("boardReadingHelp")}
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
          <div className="mt-3">{feedback(round)}</div>
        </>
      )}

      {phase === "over" && (
        <GameOverPanel
          score={score}
          attempts={log.length}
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
          {feedback(log[reviewIndex])}
        </ReviewNav>
      )}

      <BoardReadingGuide open={guideOpen} onClose={() => setGuideOpen(false)} />
    </PageShell>
  );
}
