"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { track } from "@/lib/analytics";
import { shortDay, useToday } from "@/lib/useToday";
import { playSound } from "@/lib/sound";
import { getVariant } from "@/poker/variants/registry";
import { EXAM_QUESTIONS, PASS_PERCENT } from "@/drills/exam/exam";
import { localDateString } from "@/drills/daily/daily";
import { dealNote, dueNotes, NOTE_GAPS, NOTE_SESSION, nextDue, noteKey, noteSession, type NoteEntry } from "@/drills/notes/notes";
import { useNotes } from "@/stores/notes";
import { PageShell } from "../Shell";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconCalendar, IconCrown, IconHistory, IconPlay } from "../Icons";
import { LinkList, LinkRow } from "../LinkRow";
import { DRILL_UI } from "../drills/index";
import { QuestionArea } from "../drills/QuestionArea";
import { AdBanner } from "../credits/Credits";
import { usePaidStart } from "../credits/usePaidStart";
import { fill } from "@/i18n/fill";

type Phase = "start" | "playing" | "over" | "review";
const FEEDBACK_MS = 900;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
type Played = { note: NoteEntry; q: any; a: any; right?: boolean };

const uiOf = (n: NoteEntry) => DRILL_UI[n.drill]!;

function deal(note: NoteEntry): Played {
  const q = dealNote(note);
  return { note, q, a: uiOf(note).begin(q) };
}

const kindOf = (n: Pick<NoteEntry, "variant" | "drill">) => `${n.variant}/${n.drill}`;
/** Only one game and drill, or all of them (also when that one has nothing left). */
const ofKind = (notes: readonly NoteEntry[], kind: string | null) => {
  const own = notes.filter((n) => kindOf(n) === kind);
  return own.length > 0 ? own : notes;
};

/** The notebook by game and drill, most entries first. */
function summary(notes: readonly NoteEntry[]) {
  const by = new Map<string, { variant: string; drill: NoteEntry["drill"]; n: number }>();
  for (const n of notes) {
    const k = kindOf(n);
    by.set(k, { variant: n.variant, drill: n.drill, n: (by.get(k)?.n ?? 0) + 1 });
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** Missed-question notebook: the same questions again, oldest first, until each is right on three days. */
export function NotesRunner() {
  const { lang, t } = useI18n();
  usePreloadDeck();
  const notes = useNotes((s) => s.notes);
  const today = useToday();
  const due = today ? dueNotes(notes, today).length : 0;
  // The game and drill picked in the list: a round of those only.
  const [kind, setKind] = useState<string | null>(null);
  const chosen = ofKind(notes, kind);
  const chosenDue = today ? dueNotes(chosen, today).length : 0;
  const comeback = today && nextDue(notes, today);
  const [phase, setPhase] = useState<Phase>("start");
  const [queue, setQueue] = useState<NoteEntry[]>([]);
  const [index, setIndex] = useState(0);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  // A missed question waits for "next", with its explanation one tap away.
  const [explain, setExplain] = useState(false);
  const [announce, setAnnounce] = useState("");
  const phaseRef = useRef<Phase>("start");
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Credits: reviewing missed questions is free (owner decision 2026-12-22); only the ad step applies.
  const { starting, startError, begin } = usePaidStart({ free: true });
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const start = async (only: string | null) => {
    clearTimeout(timerRef.current);
    const round = noteSession(ofKind(useNotes.getState().notes, only), localDateString(new Date()));
    if (round.length === 0) return go("start");
    const step = await begin(round.some((n) => uiOf(n).table3D));
    if (step === "busy") return;
    if (step !== "ok") return go("start");
    setQueue(round);
    setIndex(0);
    setLog([]);
    setAnnounce("");
    setExplain(false);
    setCurrent(deal(round[0]));
    track("notes-start");
    go("playing");
  };

  const next = () => {
    if (phaseRef.current !== "playing") return;
    setExplain(false);
    if (index + 1 < queue.length) {
      setIndex(index + 1);
      setCurrent(deal(queue[index + 1]));
    } else {
      track("notes-finish");
      go("over");
    }
  };

  const answer = (a: Played["a"]) => {
    if (!current || current.right !== undefined || phaseRef.current !== "playing") return;
    const ui = uiOf(current.note);
    const played = { ...current, a };
    setCurrent(played);
    if (!ui.isDone(played.q, a)) return;
    const right = ui.points(played.q, a) === ui.possible(played.q);
    const done = { ...played, right };
    setCurrent(done);
    setLog((l) => [...l, done]);
    if (right) useNotes.getState().solve(played.note);
    else useNotes.getState().miss(played.note);
    playSound(right ? "correct" : "wrong");
    setAnnounce(`${index + 1}. ${t(right ? "correctTitle" : "wrongTitle")}`);
    if (right) timerRef.current = setTimeout(next, FEEDBACK_MS);
  };

  const leave = () => {
    clearTimeout(timerRef.current);
    go(phase === "review" ? "over" : "start");
  };

  const shownNote = phase === "playing" && current ? current.note : phase === "review" && log[reviewIndex] ? log[reviewIndex].note : null;
  const shownSpec = shownNote && getVariant(shownNote.variant);
  const solved = log.filter((p) => p.right).length;
  const left = new Set(notes.map(noteKey));
  const out = log.filter((p) => !left.has(noteKey(p.note))).length;
  const kinds = summary(notes);
  const resting = comeback && fill(t("notesResting"), { n: notes.length - due, day: shortDay(comeback, lang) });

  return (
    <PageShell
      title={shownNote ? t(`drill_${shownNote.drill}` as MessageKey) : t("notesTitle")}
      game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined}
      icon={<IconHistory className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? leave : undefined}
      backHref="/challenge/"
      view={`${phase}:${index}`}
      wide={phase === "playing"}
    >
      {phase === "start" && notes.length === 0 && (
        <div className="mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col gap-3">
          <div className="panel flex flex-col gap-3.5 p-4">
            <p className="text-balance break-keep py-2 text-center text-[15px] leading-relaxed text-white/85">{t("notesEmpty")}</p>
            <Link href="/" className="btn-primary">
              {t("notesGoPractice")}
            </Link>
          </div>
          <LinkList>
            <li>
              <LinkRow href="/daily/" title={t("dailyTitle")} hint={t("dailyTagline")} Icon={IconCalendar} />
            </li>
            <li>
              <LinkRow href="/exam/" title={t("examTitle")} hint={fill(t("homeHint_exam"), { n: EXAM_QUESTIONS, pass: PASS_PERCENT })} Icon={IconCrown} />
            </li>
          </LinkList>
        </div>
      )}
      {phase === "start" && notes.length > 0 && (
        <div className="panel mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col gap-3.5 p-4">
          <p className="text-sm leading-relaxed text-white/80">{fill(t("notesIntro"), { a: NOTE_GAPS[0], b: NOTE_GAPS[1], times: NOTE_GAPS.length + 1 })}</p>
          <div className="tabular">
            <p className="text-lg font-extrabold text-gold-300">{due > 0 ? fill(t("notesCount"), { n: due }) : t("notesNone")}</p>
            {resting && <p className="mt-0.5 text-sm text-white/75">{resting}</p>}
          </div>
          <button type="button" className="btn-primary text-lg" disabled={starting} onClick={() => void start(kind)}>
            <IconPlay className="h-4 w-4" /> {fill(t(chosenDue > 0 ? "notesStart" : "notesAhead"), { n: Math.min(NOTE_SESSION, chosenDue || chosen.length) })}
          </button>
          {chosenDue === 0 && <p className="-mt-2 text-center text-xs text-white/70">{t("notesAheadHint")}</p>}
          {startError && (
            <p role="alert" className="text-sm font-bold text-red-200">
              {startError}
            </p>
          )}
          {kinds.length > 1 && <p className="-mb-2 text-xs text-white/70">{t("notesPickKind")}</p>}
          <ul className="divide-y divide-white/[0.07]" aria-label={t("notesByGame")}>
            {kinds.map((s) => {
              const spec = getVariant(s.variant);
              const on = kind === kindOf(s);
              const Row = kinds.length > 1 ? "button" : "div";
              return (
                <li key={kindOf(s)}>
                  <Row {...(Row === "button" && { type: "button", "aria-pressed": on, onClick: () => setKind(on ? null : kindOf(s)) })} className={`flex w-full items-center gap-3 py-2 text-left ${Row === "button" ? "rounded-xl px-2" : ""} ${on ? "bg-gold-400/15 ring-1 ring-inset ring-gold-400/60" : Row === "button" ? "hover:bg-white/[0.05]" : ""}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{spec.name[lang]}</span>
                    <span className="block truncate text-xs text-white/60">{t(`drill_${s.drill}` as MessageKey)}</span>
                  </span>
                  <VariantBadges spec={spec} short />
                  <span className="tabular min-w-5 text-right text-sm font-extrabold text-lose">{s.n}</span>
                  </Row>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {phase === "playing" && current && (
        <>
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          <div className="mb-3 flex items-center gap-3 [@media(max-height:760px)]:mb-2 flat:mb-1!">
            <div className="flex min-w-0 flex-1 gap-1" aria-hidden>
              {queue.map((n, i) => (
                <span key={noteKey(n)} className={`h-1.5 flex-1 rounded-full ${i < index ? "bg-gold-400" : i === index ? "bg-gold-200" : "bg-black/35"}`} />
              ))}
            </div>
            <span className="tabular panel px-3 py-1.5 text-sm font-extrabold text-gold-200">
              {index + 1} / {queue.length}
            </span>
          </div>
          <QuestionArea
            id={noteKey(current.note)}
            ui={uiOf(current.note)}
            spec={getVariant(current.note.variant)}
            q={current.q}
            a={current.a}
            onAnswer={answer}
            waiting={current.right === false}
            explain={explain}
            onExplain={setExplain}
            onNext={next}
            report={current.note}
          />
        </>
      )}

      {phase === "over" && (
        <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
          <p className="eyebrow">{t("notesTitle")}</p>
          <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">
            {solved}
            <span className="text-2xl text-white/60"> / {log.length}</span>
          </div>
          <p className="text-sm text-white/75">{fill(t("notesResult"), { out, left: notes.length })}{resting && ` ${resting}`}</p>
          <div className="flex w-full gap-2">
            <button
              type="button"
              className="btn-ghost flex-1"
              onClick={() => {
                setReviewIndex(0);
                go("review");
              }}
            >
              <IconHistory /> {t("review")}
            </button>
            {due > 0 ? (
              <button type="button" className="btn-primary flex-1" onClick={() => void start(chosenDue > 0 ? kind : null)}>
                <IconPlay className="h-4 w-4" /> {t("notesNext")}
              </button>
            ) : (
              <Link href="/" className="btn-primary flex-1">
                {t("notesGoPractice")}
              </Link>
            )}
          </div>
          <AdBanner />
        </div>
      )}

      {phase === "review" &&
        log[reviewIndex] &&
        (() => {
          const p = log[reviewIndex];
          const spec = getVariant(p.note.variant);
          const ui = uiOf(p.note);
          return (
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")} right={log.map((p) => p.right === true)} report={p.note}>
              <p className="flex items-center justify-center gap-2 text-sm font-bold text-white/80">
                <VariantBadges spec={spec} /> {t(`drill_${p.note.drill}` as MessageKey)}
              </p>
              <ui.Review key={`${noteKey(p.note)}:${reviewIndex}`} spec={spec} q={p.q} a={p.a} />
            </ReviewNav>
          );
        })()}
    </PageShell>
  );
}
