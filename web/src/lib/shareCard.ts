import type { Grade } from "@/stores/progress";

/** What the result picture shows. Nothing here identifies the player. */
export interface ShareCard {
  /** Small line on top, e.g. "Badugi" or the day's rotation. */
  eyebrow: string;
  title: string;
  score: number;
  total: number;
  grade: Grade;
  gradeText: string;
  facts: { label: string; value: string }[];
  date: string;
  /** Shown at the bottom, without the protocol. */
  site: string;
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const FONT = '"Pretendard Variable", Pretendard, system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const GRADE_COLOR: Record<Grade, string> = { S: "#f5d27a", A: "#34d399", B: "#38bdf8", C: "#d4d4d4", D: "#fca5a5" };

/** The link that goes with the picture; ?ref=share is how GoatCounter tells these visits apart. */
export const shareUrl = (site: string, path: string) => `${site}${path}?ref=share`;

export const shareFileName = (date: string) => `dealer-master-${date}.png`;

/** Largest font size (from `size` down) at which the text fits the width. */
export function fitSize(measure: (size: number) => number, size: number, maxWidth: number, min = 28): number {
  let s = size;
  while (s > min && measure(s) > maxWidth) s -= 2;
  return s;
}

/** Draws the card in the app's own look: felt, gold score, letter grade. */
export function drawShareCard(ctx: CanvasRenderingContext2D, card: ShareCard, logo: CanvasImageSource | null) {
  const mid = CARD_WIDTH / 2;
  const text = (s: string, y: number, size: number, color: string, weight = 800, x = mid, maxWidth = CARD_WIDTH - 180) => {
    const font = (px: number) => `${weight} ${px}px ${FONT}`;
    const px = fitSize(
      (n) => {
        ctx.font = font(n);
        return ctx.measureText(s).width;
      },
      size,
      maxWidth,
    );
    ctx.font = font(px);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  const felt = ctx.createRadialGradient(mid, 420, 60, mid, 560, 1000);
  felt.addColorStop(0, "#1c6a40");
  felt.addColorStop(0.5, "#0f3d22");
  felt.addColorStop(1, "#04170c");
  ctx.fillStyle = felt;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.strokeStyle = "#a8761a";
  ctx.lineWidth = 4;
  box(36, 36, CARD_WIDTH - 72, CARD_HEIGHT - 72, 56);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  if (logo) ctx.drawImage(logo, mid - 60, 84, 120, 120);
  text(card.eyebrow, 280, 38, "#fbe7b0", 700);
  text(card.title, 356, 64, "#ffffff", 900);

  text(String(card.score), 640, 260, "#f5d27a", 900);
  text(`/ ${card.total}`, 720, 56, "rgba(255,255,255,0.65)", 700);

  ctx.fillStyle = GRADE_COLOR[card.grade];
  box(mid - 75, 780, 150, 150, 36);
  ctx.fill();
  text(card.grade, 893, 108, "#04170c", 900);
  text(card.gradeText, 990, 42, "#ffffff", 800);

  const w = (CARD_WIDTH - 180) / card.facts.length;
  ctx.fillStyle = "rgba(4,23,12,0.5)";
  box(90, 1030, CARD_WIDTH - 180, 140, 32);
  ctx.fill();
  card.facts.forEach((f, i) => {
    const x = 90 + w * (i + 0.5);
    text(f.label, 1080, 30, "rgba(255,255,255,0.65)", 700, x, w - 24);
    text(f.value, 1142, 50, "#ffffff", 800, x, w - 24);
  });

  text(`${card.date} · ${card.site}`, 1250, 34, "#fbe7b0", 700);
}
