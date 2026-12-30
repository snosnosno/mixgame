import type { QuizScene } from "./quizScene";

/** Between two questions, or a question and its explanation, the table is kept this long for the next one (ms). */
const KEEP_MS = 1500;

const PAINT_MS = 40;

const load = () => import("./quizScene");

let kept: QuizScene | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;

function close() {
  kept?.dispose();
  kept = null;
}

/** Whether this browser can show the 3D table, and its code is here. Asked before a round is paid for. */
export async function table3DReady(): Promise<boolean> {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    // Browsers allow only a few of them at a time.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    await load();
    return true;
  } catch {
    return false;
  }
}

/** The table on screen before, or a new one. `stud`: with the big indexes that game needs. */
export async function takeTable(stud: boolean): Promise<QuizScene> {
  const { QuizScene } = await load();
  // Building it holds up the page for a moment: the question is painted first.
  await new Promise((done) => setTimeout(done, PAINT_MS));
  return tableNow(stud) ?? (kept = new QuizScene(newCanvas(), stud, window.matchMedia("(prefers-reduced-motion: reduce)").matches));
}

/** The table on screen before, at once, so that nothing flickers. */
export function tableNow(stud: boolean): QuizScene | null {
  clearTimeout(closing);
  if (kept && kept.stud !== stud) close();
  return kept;
}

/** The question has left the page. */
export function leaveTable(table: QuizScene) {
  if (table !== kept) return;
  table.leave();
  clearTimeout(closing);
  closing = setTimeout(close, KEEP_MS);
}

function newCanvas() {
  const el = document.createElement("canvas");
  el.className = "absolute inset-0 h-full w-full";
  el.setAttribute("aria-hidden", "true");
  return el;
}
