"use client";

import { Dock, DockRoom } from "../Dock";
import { MyAnswer, MyTag } from "./SlipNote";
import { useAutoExplain } from "@/lib/drillPause";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { prettyCard } from "@/poker/core/cards";
import { describeShowing } from "@/poker/eval/describe";
import { compareShowing, showing } from "@/poker/stud";
import { seatPositions } from "@/drills/noLimit/table";
import { ALL_FACE_UP, liveSeats, showdownOrderPoints, showdownOrderTag, startShowdownOrder, type ShowdownOrderQuestion, type SOAnswer, type SOStep } from "@/drills/showdownOrder/showdownOrder";
import { orderSlip } from "@/drills/pickSlip";
import { showdownOrderCards } from "@/dealing/quiz/drillCards";
import { QuizTable, type QuizSeat } from "../quiz/QuizTable";
import { InPlace } from "../quiz/InPlace";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback, type TileState } from "../Table";
import { IconInfo } from "../Icons";
import { Task } from "./Task";
import { useNumberKeys } from "./useNumberKeys";
import type { DrillUI } from "./types";
import { drawRoundName, fillAmounts as fill, REPLAY_MS, SkipReplay, useReplay } from "./SceneTable";

type T = (key: MessageKey) => string;

/** Board and draw seats go by position (SB, BB … BTN); stud has no button, so seats are numbered. */
export const soSeatName = (t: T, q: Pick<ShowdownOrderQuestion, "family" | "players">, seat: number) =>
  q.family === "stud" ? fill(t("seatN"), { n: String(seat + 1) }) : seatPositions(q.players)[seat];

export function finalRoundName(t: T, q: Pick<ShowdownOrderQuestion, "family" | "draws">) {
  if (q.family === "stud") return t("street7");
  if (q.family === "draw") return (q.draws ?? 1) > 1 ? drawRoundName(t, q.draws ?? 1) : t("roundPostDraw");
  return t("roundRiver");
}

/** The round before the final one: turn, 6th street, the previous draw. */
export function previousRoundName(t: T, q: Pick<ShowdownOrderQuestion, "family" | "draws">) {
  if (q.family === "stud") return t("street6");
  if (q.family === "draw") return (q.draws ?? 1) > 1 ? drawRoundName(t, (q.draws ?? 1) - 1) : t("soBeforeDraw");
  return t("roundTurn");
}

/** Who answers: a seat's name, or "all face up". */
const answerName = (t: T, q: ShowdownOrderQuestion, seat: number) => (seat === ALL_FACE_UP ? t("soAllFaceUp") : soSeatName(t, q, seat));

function stepText(t: T, s: Pick<SOStep, "kind" | "to">) {
  switch (s.kind) {
    case "bet":
      return fill(t("nlBet"), { to: s.to! });
    case "raise":
      return fill(t("nlRaise"), { to: s.to! });
    case "call":
      return t("nlCall");
    case "check":
      return t("nlCheck");
    case "fold":
      return t("nlFold");
  }
}

const toneOf = (s: SOStep) => (s.kind === "fold" ? "text-white/50" : s.kind === "call" || s.kind === "check" ? "text-win" : "text-lose");

function markOf(q: ShowdownOrderQuestion, a: SOAnswer, seat: number): TileState {
  if (a.pick === null) return "idle";
  if (seat === a.pick) return seat === q.result.seat ? "correct" : "wrong";
  return seat === q.result.seat ? "answer" : "idle";
}

/** The final round on the table after the first `shown` actions; seats that folded have no cards. */
function SOTable({ q, a, shown, onPick, onReady, className }: { q: ShowdownOrderQuestion; a: SOAnswer; shown: number; onPick?: (seat: number) => void; onReady?: () => void; className: string }) {
  const { t } = useI18n();
  const cards = useMemo(() => showdownOrderCards(q, shown), [q, shown]);
  const live = new Set(liveSeats(q));
  const done = shown >= q.actions.length;
  const seats: QuizSeat[] = Array.from({ length: q.players }, (_, seat) => {
    const last = q.actions.slice(0, shown).findLast((s) => s.seat === seat);
    const action = q.foldedBefore[seat] ? (
      <span className="text-white/70">{t("biFolded")}</span>
    ) : q.allIn === seat ? (
      <span className="text-orange-300">
        {previousRoundName(t, q)} {t("soAllInSeat")}
      </span>
    ) : last ? (
      <span className={toneOf(last)}>{stepText(t, last)}</span>
    ) : q.actions.length === 0 ? (
      <span className="text-white/70">{t("soNoAction")}</span>
    ) : undefined;
    return { name: soSeatName(t, q, seat), state: markOf(q, a, seat), off: !!onPick && !(done && live.has(seat)), ...(cards.round ? { caption: action } : { badge: action && <span className="rounded-md bg-black/80 px-1.5 text-xs font-bold leading-[1.45]">{action}</span> }) };
  });
  const picked = useMemo(() => (a.pick === null || a.pick === ALL_FACE_UP ? [] : [a.pick]), [a.pick]);
  return (
    <section aria-label={t("nlActions")} className={`flex flex-col ${className}`}>
      <QuizTable
        cards={cards}
        seats={seats}
        lifted={picked}
        lit={null}
        titles={[t("communityCards")]}
        note={
          <>
            <span className="block">{finalRoundName(t, q)}</span>
            {cards.round && <span className="block text-gold-200">{t("soShowdown")}</span>}
          </>
        }
        asking={!!onPick && done}
        onSeat={onPick}
        onReady={onReady}
        className="flex-1"
      />
    </section>
  );
}

function Verdict({ q, a }: { q: ShowdownOrderQuestion; a: SOAnswer }) {
  const { t } = useI18n();
  const ok = showdownOrderPoints(q, a) === 1;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {t("answer")}: <b>{answerName(t, q, q.result.seat)}</b>
      {q.result.reason !== "allIn" && <> · {t(`tag_showdownOrder_${q.result.reason}` as MessageKey)}</>}
    </Feedback>
  );
}

/** Why that seat: the rule, the final round action by action, and what decided it. */
export function ShowdownOrderExplain({ q, a }: { q: ShowdownOrderQuestion; a: SOAnswer }) {
  const { t, lang } = useI18n();
  const name = (seat: number) => soSeatName(t, q, seat);
  const r = q.result;
  const slip = orderSlip(q, a.pick);
  const mine = (seat: number) => seat === a.pick && seat !== r.seat;
  const low = q.dir === "low";
  const why =
    r.reason === "allIn" ? "soWhyAllIn" : r.reason === "lastAggressor" ? "soWhyAggressor" : r.reason === "leftOfButton" ? "soWhyButton" : low ? "soWhyShowingRazz" : "soWhyShowing";
  const folded = q.foldedBefore.flatMap((f, s) => (f ? [name(s)] : []));
  const live = liveSeats(q);
  const shows = q.up && q.dir ? live.map((s) => ({ s, show: showing(q.up![s]!, low) })).sort((x, y) => (x.s === r.seat ? -1 : y.s === r.seat ? 1 : compareShowing(y.show, x.show, q.dir!))) : [];
  return (
    <div className="space-y-3">
      {slip && (
        <MyAnswer title={`${t("myAnswer")} · ${answerName(t, q, a.pick!)}`}>
          <p>{t(`soSlip_${slip}`)}</p>
        </MyAnswer>
      )}
      <p className="font-semibold">{t(q.family === "stud" ? "soRuleStud" : "soRuleBoard")}</p>
      <p className="text-sm">{t("soRuleAllIn")}</p>
      <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("soFinalRound")}>
        <h3 className="mb-1.5 font-bold text-felt-800">
          {t("soFinalRound")} · {finalRoundName(t, q)}
        </h3>
        <ol className="space-y-1">
          {q.actions.map((s, i) => (
            <li key={i} className={`flex items-baseline justify-between gap-3 text-[15px] ${s.seat === r.seat && r.reason === "lastAggressor" && i === q.actions.findLastIndex((x) => x.kind === "bet" || x.kind === "raise") ? "font-bold text-felt-800" : ""}`}>
              <span className="text-felt-950/70">
                <span className="tabular mr-1.5 text-xs text-felt-950/45">{i + 1}</span>
                {name(s.seat)}
                {mine(s.seat) && i === q.actions.findLastIndex((x) => x.seat === s.seat) && <MyTag />}
              </span>
              <span className="tabular text-right font-semibold">{stepText(t, s)}</span>
            </li>
          ))}
        </ol>
        {folded.length > 0 && <p className="mt-1.5 text-sm text-felt-950/70">{fill(t("soFoldedBefore"), { players: folded.join(", ") })}</p>}
      </section>
      {shows.length > 0 && r.reason === "bestShowing" && (
        <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("biShowingTitle")}>
          <h3 className="mb-1.5 font-bold text-felt-800">{t("biShowingTitle")}</h3>
          <ol className="space-y-1 text-[15px]">
            {shows.map((x) => (
              <li key={x.s} className={`flex justify-between gap-3 ${x.s === r.seat ? "font-bold text-felt-800" : ""}`}>
                <span>
                  {name(x.s)} {x.s === r.seat && "←"}
                  {mine(x.s) && <MyTag />}
                </span>
                <span className="tabular">
                  {q.up![x.s]!.map(prettyCard).join(" ")}
                  <span className="ml-2 text-felt-950/60">{describeShowing(x.show, low, lang)}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm font-semibold">{fill(t(why), { player: name(r.reason === "allIn" ? q.allIn! : r.seat) })}</p>
      {q.earlier && r.reason !== "lastAggressor" && slip !== "earlier" && (
        <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm">{fill(t("soWhyEarlier"), { round: previousRoundName(t, q), player: name(q.earlier.seat) })}</p>
      )}
      {r.tied.length > 1 && r.card && (
        <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm">{fill(t(low ? "soTieRazz" : "soTie"), { players: r.tied.map(name).join(", "), card: prettyCard(r.card) })}</p>
      )}
      {r.reason === "leftOfButton" && q.players === 2 && <p className="text-sm text-felt-950/70">{t("soHeadsUp")}</p>}
      {r.reason === "bestShowing" && <p className="text-sm text-felt-950/70">{t("suitOrderNote")}</p>}
      <p className="text-sm text-felt-950/70">{t("soRuleSource")}</p>
    </div>
  );
}

function Earlier({ q }: { q: ShowdownOrderQuestion }) {
  const { t } = useI18n();
  return (
    <>
      {q.allIn !== null && (
        <p className="mx-auto mb-2 w-fit max-w-full rounded-2xl bg-felt-950/50 px-3 py-1.5 text-center text-xs leading-snug text-white/85">
          {fill(t("soAllInLine"), { round: previousRoundName(t, q), player: soSeatName(t, q, q.allIn) })}{" "}
          {fill(t(q.actions.length === 0 ? "soAllInNoBet" : "soAllInSideBet"), { final: finalRoundName(t, q) })}
        </p>
      )}
      {q.earlier && (
        <p className="mx-auto mb-2 w-fit rounded-full bg-felt-950/50 px-3 py-1 text-center text-xs text-white/75">
          {fill(t("soEarlier"), { round: previousRoundName(t, q), player: soSeatName(t, q, q.earlier.seat), action: stepText(t, q.earlier) })}
        </p>
      )}
    </>
  );
}

/** "Everyone shows at once": always offered, so it is a real choice. */
function AllFaceUp({ q, a, ready, onPick }: { q: ShowdownOrderQuestion; a: SOAnswer; ready: boolean; onPick?: () => void }) {
  const { t } = useI18n();
  const picked = a.pick === ALL_FACE_UP;
  const right = q.result.seat === ALL_FACE_UP;
  const tone =
    a.pick === null ? "border-transparent bg-white/[0.07] text-white/85" : picked ? (right ? "border-win bg-win/15 text-win" : "border-lose bg-lose/15 text-lose") : right ? "border-win/60 text-win" : "border-transparent text-white/40";
  return (
    <div className="flex justify-center">
      <button type="button" disabled={!onPick || !ready} data-key="0" onClick={onPick} className={`min-h-12 w-full rounded-xl border px-5 text-[15px] font-bold sm:max-w-64 transition active:scale-95 disabled:cursor-default ${tone}`}>
        {t("soAllFaceUp")}
      </button>
    </div>
  );
}

/** A phone on its side has no height to spare: what is above and below a round table goes into its empty corners. */
const ASIDE = "flat:[&>p]:absolute flat:[&>p]:left-2 flat:[&>p]:top-2 flat:[&>p]:z-20 flat:[&>p]:max-w-[24%] flat:[&>div]:absolute flat:[&>div]:bottom-1 flat:[&>div]:left-3 flat:[&>div]:z-20";

function Play({ q, a, onChange }: { spec: VariantSpec; q: ShowdownOrderQuestion; a: SOAnswer; onChange: (a: SOAnswer) => void }) {
  const { t } = useI18n();
  const done = a.pick !== null;
  const [ready, setReady] = useState(false);
  useNumberKeys();
  const replay = useReplay(q.actions.length, done, REPLAY_MS, 0, ready);
  return (
    <>
      <InPlace done={done} ask={<Task ask={t("soAsk")} how={t(replay.replaying ? "watchShowdown" : "soTapHint")} />} verdict={<Verdict q={q} a={a} />} />
      <div className={`relative flex flex-[1000] flex-col ${q.up ? "" : ASIDE}`}>
      <Earlier q={q} />
      <SOTable q={q} a={a} shown={replay.shown} onPick={done ? undefined : (seat) => onChange({ pick: seat })} onReady={() => setReady(true)} className="min-h-56 flex-[1000] flat:min-h-44" />
      <SkipReplay replaying={replay.replaying} onSkip={replay.skip} />
      </div>
      {done ? (
        <DockRoom aside />
      ) : (
        <Dock aside>
          <AllFaceUp q={q} a={a} ready={!replay.replaying} onPick={() => onChange({ pick: ALL_FACE_UP })} />
        </Dock>
      )}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: ShowdownOrderQuestion; a: SOAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Task ask={t("soAsk")} />
      <Earlier q={q} />
      <SOTable q={q} a={a} shown={q.actions.length} className="min-h-[min(48dvh,30rem)] flex-[1000] flat:min-h-44" />
      <div className="mt-2 space-y-2">
        <AllFaceUp q={q} a={a} ready />
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <ShowdownOrderExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const showdownOrderUI: DrillUI<ShowdownOrderQuestion, SOAnswer> = {
  table3D: true,
  pointRule: "onePointEach",
  begin: startShowdownOrder,
  isDone: (_q, a) => a.pick !== null,
  points: showdownOrderPoints,
  possible: () => 1,
  tag: showdownOrderTag,
  Play,
  Review,
};
