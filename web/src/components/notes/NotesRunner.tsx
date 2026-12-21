"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { track } from "@/lib/analytics";
import { playSound } from "@/lib/sound";
import { getVariant } from "@/poker/variants/registry";
import { dealNote, NOTE_SESSION, noteKey, noteSession, type NoteEntry } from "@/drills/notes/notes";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { newPlayId, useAccess, useAdFree, useCreditToday, useCredits } from "@/stores/credits";
import { useNotes } from "@/stores/notes";
import { adDue, countGame } from "@/ads/gate";
import { PageShell } from "../Shell";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconHistory, IconPlay } from "../Icons";
import { AdGate } from "../AdGate";
import { DRILL_UI } from "../drills/index";
import { AdBanner, LockGate, PlayCost, useCreditError } from "../credits/Credits";

type Phase = "start" | "ad" | "playing" | "over" | "review";
const FEEDBACK_MS = 900;
const MISS_MS = 2500;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
type Played = { note: NoteEntry; q: any; a: any; right?: boolean };

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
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
  // Credits: a review round is paid like a practice round (ADR 0007).
  const creditDay = useCreditToday();
  const creditsReady = useCredits((s) => s.ready);
  const access = useAccess(creditDay);
  const adFree = useAdFree();
  const play = useCredits((s) => s.play);
  const errorText = useCreditError();
  const playIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const pay = async () => {
    if (!CREDITS_ENABLED) return true;
    playIdRef.current ??= newPlayId();
    startingRef.current = true;
    setStarting(true);
    const r = await play(playIdRef.current);
    startingRef.current = false;
    setStarting(false);
    if (r.ok) {
      playIdRef.current = null;
      return true;
    }
    setStartError(r.error === "offline" ? t("needOnline") : errorText(r.error));
    go("start");
    return false;
  };

  const start = async () => {
    clearTimeout(timerRef.current);
    if (startingRef.current) return;
    const round = noteSession(useNotes.getState().notes);
    if (round.length === 0) return go("start");
    if (CREDITS_ENABLED && access === "locked") return go("start");
    if (adDue(adFree)) return go("ad");
    setStartError("");
    if (!(await pay())) return;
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
  const locked = CREDITS_ENABLED && creditsReady && access === "locked";
  const waiting = CREDITS_ENABLED && (!creditsReady || access === null);
  const solved = log.filter((p) => p.right).length;

  return (
    <PageShell
      title={shownNote ? t(`drill_${shownNote.drill}` as MessageKey) : t("notesTitle")}
      game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined}
      icon={<IconHistory className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? leave : undefined}
    >
      {phase === "start" && notes.length > 0 && waiting && <div className="min-h-[50dvh]" aria-busy="true" />}
      {phase === "start" && notes.length > 0 && locked && <LockGate />}
      {phase === "start" && (notes.length === 0 || (!waiting && !locked)) && (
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
              {CREDITS_ENABLED && <PlayCost today={creditDay} />}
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
          <div className="mb-3 flex items-center gap-3">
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
            return <ui.Play key={noteKey(current.note)} spec={getVariant(current.note.variant)} q={current.q} a={current.a} onChange={answer} />;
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
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")}>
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
