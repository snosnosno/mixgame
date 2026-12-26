"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { track } from "@/lib/analytics";
import { playSound } from "@/lib/sound";
import { getVariant } from "@/poker/variants/registry";
import { dealNote, NOTE_SESSION, noteKey, noteSession, type NoteEntry } from "@/drills/notes/notes";
import { useNotes } from "@/stores/notes";
import { countGame } from "@/ads/gate";
import { PLAY_AREA } from "../Dock";
import { PageShell } from "../Shell";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconHistory, IconPlay } from "../Icons";
import { AdGate } from "../AdGate";
import { DRILL_UI } from "../drills/index";
import { AdBanner } from "../credits/Credits";
import { usePaidStart } from "../credits/usePaidStart";
import { fill } from "@/i18n/fill";

type Phase = "start" | "ad" | "playing" | "over" | "review";
const FEEDBACK_MS = 900;
const MISS_MS = 2500;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
type Played = { note: NoteEntry; q: any; a: any; right?: boolean };

const uiOf = (n: NoteEntry) => DRILL_UI[n.drill]!;

function deal(note: NoteEntry): Played {
  const q = dealNote(note);
  return { note, q, a: uiOf(note).begin(q) };
}

/** The notebook by game and drill, most entries first. */
function summary(notes: readonly NoteEntry[]) {
  const by = new Map<string, { variant: string; drill: string; n: number }>();
  for (const n of notes) {
    const k = `${n.variant}/${n.drill}`;
    by.set(k, { variant: n.variant, drill: n.drill, n: (by.get(k)?.n ?? 0) + 1 });
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** Missed-question notebook: the same questions again, oldest first; a right answer takes one out. */
export function NotesRunner() {
  const { lang, t } = useI18n();
  usePreloadDeck();
  const notes = useNotes((s) => s.notes);
  const [phase, setPhase] = useState<Phase>("start");
  const [queue, setQueue] = useState<NoteEntry[]>([]);
  const [index, setIndex] = useState(0);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [announce, setAnnounce] = useState("");
  const phaseRef = useRef<Phase>("start");
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Credits: reviewing missed questions is free (owner decision 2026-12-22); only the ad step applies.
  const { starting, startError, begin } = usePaidStart(true);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // As in the drills: when the focused control goes away, focus stays in the question.
  const questionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase !== "playing") return;
    const el = document.activeElement;
    if (!el || el === document.body) questionRef.current?.focus({ preventScroll: true });
  }, [phase, current]);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const start = async () => {
    clearTimeout(timerRef.current);
    const round = noteSession(useNotes.getState().notes);
    if (round.length === 0) return go("start");
    const step = await begin();
    if (step === "busy") return;
    if (step === "ad") return go("ad");
    if (step !== "ok") return go("start");
    setQueue(round);
    setIndex(0);
    setLog([]);
    setAnnounce("");
    setCurrent(deal(round[0]));
    track("notes-start");
    go("playing");
  };

  const answer = (a: Played["a"]) => {
    if (!current || current.right !== undefined || phaseRef.current !== "playing") return;
    const ui = uiOf(current.note);
    const next = { ...current, a };
    setCurrent(next);
    if (!ui.isDone(next.q, a)) return;
    const right = ui.points(next.q, a) === ui.possible(next.q);
    const done = { ...next, right };
    setCurrent(done);
    setLog((l) => [...l, done]);
    if (right) useNotes.getState().solve(next.note);
    else useNotes.getState().miss(next.note);
    playSound(right ? "correct" : "wrong");
    setAnnounce(`${index + 1}. ${t(right ? "correctTitle" : "wrongTitle")}`);
    timerRef.current = setTimeout(() => {
      if (phaseRef.current !== "playing") return;
      if (index + 1 < queue.length) {
        setIndex(index + 1);
        setCurrent(deal(queue[index + 1]));
      } else {
        countGame();
        track("notes-finish");
        go("over");
      }
    }, right ? FEEDBACK_MS : MISS_MS);
  };

  const leave = () => {
    clearTimeout(timerRef.current);
    go(phase === "review" ? "over" : "start");
  };

  const shownNote = phase === "playing" && current ? current.note : phase === "review" && log[reviewIndex] ? log[reviewIndex].note : null;
  const shownSpec = shownNote && getVariant(shownNote.variant);
  const solved = log.filter((p) => p.right).length;

  return (
    <PageShell
      title={shownNote ? t(`drill_${shownNote.drill}` as MessageKey) : t("notesTitle")}
      game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined}
      icon={<IconHistory className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? leave : undefined}
      view={`${phase}:${index}`}
      wide={phase === "playing"}
    >
      {phase === "start" && (
        <div className="panel mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col gap-4 p-5 text-center">
          <div className="flex flex-col items-center gap-2">
            <h2 className="text-3xl font-black tracking-tight">{t("notesTitle")}</h2>
            <p className="text-balance break-keep text-sm leading-relaxed text-white/75">{fill(t("notesIntro"), { n: NOTE_SESSION })}</p>
          </div>
          {notes.length === 0 ? (
            <>
              <p className="rounded-2xl border border-white/10 bg-felt-950/40 px-4 py-4 text-sm font-bold text-white/75">{t("notesEmpty")}</p>
              <Link href="/" className="btn-primary">
                {t("notesGoPractice")}
              </Link>
            </>
          ) : (
            <>
              <p className="tabular text-lg font-extrabold text-gold-300">{fill(t("notesCount"), { n: notes.length })}</p>
              <button type="button" className="btn-primary text-lg" disabled={starting} onClick={() => void start()}>
                <IconPlay className="h-4 w-4" /> {fill(t("notesStart"), { n: Math.min(NOTE_SESSION, notes.length) })}
              </button>
              {startError && (
                <p role="alert" className="text-sm font-bold text-red-200">
                  {startError}
                </p>
              )}
              <ul className="space-y-1.5 text-left" aria-label={t("notesByGame")}>
                {summary(notes).map((s) => {
                  const spec = getVariant(s.variant);
                  return (
                    <li key={`${s.variant}/${s.drill}`} className="flex items-center gap-2.5 rounded-xl bg-felt-950/35 px-3 py-2">
                      <VariantBadges spec={spec} />
                      <span className="min-w-0 flex-1 truncate text-sm">
                        <b>{spec.name[lang]}</b> <span className="text-white/60">· {t(`drill_${s.drill}` as MessageKey)}</span>
                      </span>
                      <span className="tabular text-sm font-extrabold text-lose">{s.n}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}

      {phase === "ad" && <AdGate onDone={() => void start()} onLater={() => go("start")} />}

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
          {(() => {
            const ui = uiOf(current.note);
            return (
              <div ref={questionRef} tabIndex={-1} className={`${PLAY_AREA} outline-none`}>
                <ui.Play key={noteKey(current.note)} spec={getVariant(current.note.variant)} q={current.q} a={current.a} onChange={answer} />
              </div>
            );
          })()}
        </>
      )}

      {phase === "over" && (
        <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
          <p className="eyebrow">{t("notesTitle")}</p>
          <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">
            {solved}
            <span className="text-2xl text-white/60"> / {log.length}</span>
          </div>
          <p className="text-sm text-white/75">{fill(t("notesResult"), { solved, left: notes.length })}</p>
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
            {notes.length > 0 ? (
              <button type="button" className="btn-primary flex-1" onClick={() => void start()}>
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
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")} report={p.note}>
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
