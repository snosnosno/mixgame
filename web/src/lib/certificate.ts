import { fitSize } from "./shareCard";

/**
 * The mock exam's certificate picture. It is drawn on the player's own device and never uploaded:
 * the name is whatever they typed, and the exam number lets anyone replay the same exam.
 */
export interface Certificate {
  /** "수료증" / "Certificate". */
  heading: string;
  /** "딜러 마스터 모의 시험" */
  title: string;
  name: string;
  /** The sentence under the name, already filled in. */
  body: string;
  facts: { label: string; value: string }[];
  /** Small print: what this is and what it is not. */
  note: string;
  site: string;
}

export const CERT_WIDTH = 1600;
export const CERT_HEIGHT = 1132;
const FONT = '"Pretendard Variable", Pretendard, system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

export const certificateFileName = (seed: string, date: string) => `dealer-master-certificate-${date}-${seed}.png`;

/** Splits text into lines that fit the width (by words, or by characters for text without spaces). */
export function wrapLines(text: string, measure: (s: string) => number, maxWidth: number, maxLines = 3): string[] {
  const words = text.includes(" ") ? text.split(" ") : [...text];
  const glue = text.includes(" ") ? " " : "";
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line}${glue}${w}` : w;
    if (line && measure(next) > maxWidth) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) return [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(glue)];
  return lines;
}

export function drawCertificate(ctx: CanvasRenderingContext2D, cert: Certificate, logo: CanvasImageSource | null) {
  const mid = CERT_WIDTH / 2;
  const font = (px: number, weight: number) => `${weight} ${px}px ${FONT}`;
  const text = (s: string, y: number, size: number, color: string, weight = 800, x = mid, maxWidth = CERT_WIDTH - 320) => {
    const px = fitSize(
      (n) => {
        ctx.font = font(n, weight);
        return ctx.measureText(s).width;
      },
      size,
      maxWidth,
      20,
    );
    ctx.font = font(px, weight);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  // Paper with a felt border, gold frame.
  ctx.fillStyle = "#0f3d22";
  ctx.fillRect(0, 0, CERT_WIDTH, CERT_HEIGHT);
  ctx.fillStyle = "#fbf6e8";
  box(40, 40, CERT_WIDTH - 80, CERT_HEIGHT - 80, 28);
  ctx.fill();
  ctx.strokeStyle = "#a8761a";
  ctx.lineWidth = 6;
  box(64, 64, CERT_WIDTH - 128, CERT_HEIGHT - 128, 20);
  ctx.stroke();
  ctx.lineWidth = 2;
  box(80, 80, CERT_WIDTH - 160, CERT_HEIGHT - 160, 14);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  if (logo) ctx.drawImage(logo, mid - 55, 120, 110, 110);
  text(cert.heading, 320, 84, "#7a5410", 900);
  text(cert.title, 382, 38, "#0f3d22", 800);

  text(cert.name, 530, 96, "#04170c", 900, mid, CERT_WIDTH - 400);
  ctx.strokeStyle = "#a8761a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mid - 380, 566);
  ctx.lineTo(mid + 380, 566);
  ctx.stroke();

  ctx.font = font(34, 600);
  ctx.fillStyle = "#24332a";
  wrapLines(cert.body, (s) => ctx.measureText(s).width, CERT_WIDTH - 400).forEach((l, i) => ctx.fillText(l, mid, 640 + i * 50));

  const w = (CERT_WIDTH - 320) / cert.facts.length;
  ctx.fillStyle = "rgba(15,61,34,0.08)";
  box(160, 790, CERT_WIDTH - 320, 130, 24);
  ctx.fill();
  cert.facts.forEach((f, i) => {
    const x = 160 + w * (i + 0.5);
    text(f.label, 838, 26, "#5b6b60", 700, x, w - 24);
    text(f.value, 892, 42, "#04170c", 800, x, w - 24);
  });

  ctx.font = font(22, 500);
  ctx.fillStyle = "#5b6b60";
  wrapLines(cert.note, (s) => ctx.measureText(s).width, CERT_WIDTH - 360, 2).forEach((l, i) => ctx.fillText(l, mid, 978 + i * 30));
  text(cert.site, 1046, 24, "#7a5410", 700);
}
