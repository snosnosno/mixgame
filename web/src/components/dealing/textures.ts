import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { isThemeId, type ThemeId } from "@/credits/catalog";
import { CARD, JUMBO } from "@/dealing/layout";
import { parseCard, rankLabel, type Suit } from "@/poker/core/cards";

/** Every surface is drawn here at start-up, so the table needs no image downloads beyond the card faces. */
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function canvas(w: number, h: number, draw: Draw): HTMLCanvasElement {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  const g = el.getContext("2d");
  if (!g) throw new Error("No 2D canvas");
  draw(g, w, h);
  return el;
}

function colour(w: number, h: number, draw: Draw): CanvasTexture {
  const t = new CanvasTexture(canvas(w, h, draw));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const CW = 508;
const CH = Math.round((CW * CARD.h) / CARD.w);
const CORNER = CW * 0.052;

/** Card stock: off-white with rounded corners; outside the corners stays transparent. */
function stock(g: CanvasRenderingContext2D, w: number, h: number) {
  g.beginPath();
  g.roundRect(0, 0, w, h, CORNER);
  g.clip();
  g.fillStyle = "#f6f3ea";
  g.fillRect(0, 0, w, h);
}

const RANK_STROKE = 112;

/** The app's own card face. The SVG has no width/height, which some browsers need to draw it. */
export async function cardFace(code: string): Promise<Texture> {
  const res = await fetch(`/cards/${code}.svg`);
  if (!res.ok) throw new Error(`Card ${code}: ${res.status}`);
  const svg = (await res.text())
    .replace("<svg ", `<svg width="${CW}" height="${CH}" `)
    // The strokes of the rank in the corner: on the table a card is small, and thin ones fade.
    .replace('stroke-width="80"', `stroke-width="${RANK_STROKE}"`);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return colour(CW, CH, (g, w, h) => {
    stock(g, w, h);
    g.drawImage(img, 0, 0, w, h);
  });
}

/** Suits in a box of 100 by 100, in the colours of the app's cards. */
const SUIT: Record<Suit, { path: string; colour: string }> = {
  H: { path: "M50 92C16 62 4 46 4 29C4 14 15 6 27 6C37 6 46 12 50 22C54 12 63 6 73 6C85 6 96 14 96 29C96 46 84 62 50 92Z", colour: "#e8262b" },
  D: { path: "M50 3L88 50L50 97L12 50Z", colour: "#1f2fd6" },
  S: { path: "M50 4C80 32 95 46 95 62C95 75 86 82 75 82C66 82 58 78 54 70C55 82 59 91 67 96H33C41 91 45 82 46 70C42 78 34 82 25 82C14 82 5 75 5 62C5 46 20 32 50 4Z", colour: "#15171c" },
  C: { path: "M50 4A22 22 0 0 1 66 41A22 22 0 1 1 55 66C56 80 60 90 68 96H32C40 90 44 80 45 66A22 22 0 1 1 34 41A22 22 0 0 1 50 4Z", colour: "#1b8a2f" },
};
/** Jumbo index, as in stud card rooms: of cards lying over each other only a strip is seen, and it has to be read from across the table. */
export const jumboFace = (code: string): Texture =>
  colour(CW, CH, (g, w, h) => {
    stock(g, w, h);
    const { path, colour: ink } = SUIT[parseCard(code).suit];
    const suit = (x: number, y: number, size: number) => {
      g.save();
      g.translate(x, y);
      g.scale(size / 100, size / 100);
      g.fill(new Path2D(path));
      g.restore();
    };
    g.fillStyle = ink;
    const strip = (w * (JUMBO - 0.2)) / CARD.w;
    g.font = `800 ${h * 0.5}px Arial, sans-serif`;
    g.textBaseline = "alphabetic";
    g.save();
    g.translate(w * 0.025, h * 0.43);
    const label = rankLabel(code);
    g.scale(strip / g.measureText(label).width, 1);
    g.fillText(label, 0, 0);
    g.restore();
    suit(w * 0.03, h * 0.52, strip * 0.95);
    suit(w * 0.46, h * 0.46, w * 0.48);
  });

/** A casino back: wine red, white border, fine engraved lattice with a rosette. */
export function cardBack(): Texture {
  return colour(CW, CH, (g, w, h) => {
    stock(g, w, h);
    const m = w * 0.065;
    g.beginPath();
    g.roundRect(m, m, w - 2 * m, h - 2 * m, CORNER * 0.6);
    g.clip();
    g.fillStyle = "#7d1420";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(250,232,214,0.62)";
    g.lineWidth = 1.7;
    const step = w / 17;
    for (let i = -h; i < w + h; i += step) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + h, h);
      g.moveTo(i, 0);
      g.lineTo(i - h, h);
      g.stroke();
    }
    g.fillStyle = "rgba(250,232,214,0.7)";
    for (let y = 0, r = 0; y < h; y += step, r++)
      for (let x = 0; x < w; x += step) {
        g.beginPath();
        g.arc(x, y + step / 2, 2.6, 0, 7);
        g.fill();
      }
    const rosette = (cy: number, R: number) => {
      g.save();
      g.translate(w / 2, cy);
      g.fillStyle = "#7d1420";
      g.beginPath();
      g.arc(0, 0, R * 1.08, 0, 7);
      g.fill();
      g.strokeStyle = "rgba(250,232,214,0.85)";
      for (let i = 0; i < 24; i++) {
        g.rotate(Math.PI / 12);
        g.beginPath();
        g.ellipse(R * 0.5, 0, R * 0.5, R * 0.2, 0, 0, 7);
        g.stroke();
      }
      g.lineWidth = 5;
      g.beginPath();
      g.arc(0, 0, R * 1.06, 0, 7);
      g.stroke();
      g.restore();
    };
    rosette(h / 2, w * 0.27);
    g.strokeStyle = "rgba(250,232,214,0.9)";
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(m + 9, m + 9, w - 2 * m - 18, h - 2 * m - 18, CORNER * 0.4);
    g.stroke();
  });
}

/** Card edges seen from the side of the deck. */
export function deckEdge(): Texture {
  const t = colour(8, 512, (g, w, h) => {
    g.fillStyle = "#ece7da";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 52; i++) {
      g.fillStyle = `rgba(70,58,46,${0.3 + (i % 3) * 0.12})`;
      g.fillRect(0, (i * h) / 52, w, 3);
    }
  });
  t.wrapS = RepeatWrapping;
  return t;
}

/** The colours of the cloth in each table theme (catalog.ts THEMES). */
const CLOTH: Record<ThemeId | "felt", { light: string; dark: string; frame: string; sheen: string; desk: string }> = {
  felt: { light: "#0f5f3c", dark: "#093f28", frame: "#0b4a2f", sheen: "#3f8f6a", desk: "#14533a" },
  navy: { light: "#1b4180", dark: "#102a58", frame: "#143265", sheen: "#5577b8", desk: "#1a3b72" },
  burgundy: { light: "#7a2038", dark: "#501222", frame: "#5e1729", sheen: "#b0566e", desk: "#6a1c31" },
};
/** The theme the page is painted in (`paintTheme`), also while one is only previewed. */
export function clothTheme(): keyof typeof CLOTH {
  const id = document.documentElement.dataset.theme;
  return isThemeId(id) ? id : "felt";
}
export const clothColours = () => CLOTH[clothTheme()];

/** Woven speed cloth with the betting line and the house name printed on. */
export function felt(rx: number, rz: number, marks: readonly { x: number; z: number }[], size: { w: number; h: number }): Texture {
  const cloth = clothColours();
  const w = 2048;
  const h = Math.round((w * rz) / rx);
  return colour(w, h, (g) => {
    const light = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.56);
    light.addColorStop(0, cloth.light);
    light.addColorStop(1, cloth.dark);
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
    // Cloth is never one flat colour: faint uneven patches where hands and cards have rubbed it.
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 60 + Math.random() * 190;
      const p = g.createRadialGradient(x, y, 0, x, y, r);
      p.addColorStop(0, i % 2 ? "rgba(255,255,255,0.012)" : "rgba(0,12,8,0.03)");
      p.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = p;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.strokeStyle = "rgba(236,205,132,0.55)";
    g.lineWidth = (w / (2 * rx)) * 0.45;
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * 0.265, h * 0.245, 0, 0, 7);
    g.stroke();
    // Printed frames for the pot and the muck, over the betting line where they meet.
    const cm = w / (2 * rx);
    for (const { x, z } of marks) {
      g.beginPath();
      g.roundRect((x + rx - size.w / 2) * cm, (z + rz - size.h / 2) * cm, size.w * cm, size.h * cm, 1.4 * cm);
      g.fillStyle = cloth.frame;
      g.fill();
      g.stroke();
    }
    g.fillStyle = "rgba(236,205,132,0.34)";
    g.textAlign = "center";
    g.textBaseline = "middle";
    // Fits inside the betting line on the narrow table too.
    g.font = `700 ${(w / (2 * rx)) * Math.min(3.1, rx * 0.047)}px Georgia, serif`;
    g.fillText("D E A L E R   M A S T E R", w / 2, h * 0.375);
  });
}

/** Height of the weave (felt) or the grain (leather), tiled. */
export function grain(kind: "cloth" | "leather", repeat: number): Texture {
  const n = 256;
  const el = canvas(n, n, (g) => {
    const px = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const weave = kind === "cloth" ? 26 * (Math.sin((x * Math.PI) / 2) * Math.sin((y * Math.PI) / 2)) : 0;
        const v = 128 + weave + (Math.random() - 0.5) * (kind === "cloth" ? 90 : 26);
        px.data.set([v, v, v, 255], (y * n + x) * 4);
      }
    g.putImageData(px, 0, 0);
    if (kind === "leather")
      for (let i = 0; i < 900; i++) {
        g.strokeStyle = `rgba(0,0,0,${0.1 + Math.random() * 0.2})`;
        g.beginPath();
        g.arc(Math.random() * n, Math.random() * n, 3 + Math.random() * 5, 0, 7);
        g.stroke();
      }
  });
  const t = new CanvasTexture(el);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/** Edge of a clay chip: its colour with six inlaid spots. */
export function chipEdge(base: string, spot: string): Texture {
  return colour(768, 64, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = spot;
    for (let i = 0; i < 6; i++) g.fillRect((i * w) / 6 + 20, 0, w / 14, h);
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(0, 0, w, 5);
    g.fillRect(0, h - 5, w, 5);
  });
}

/** Face of a chip, or of the dealer button when `label` is long. */
export function chipFace(base: string, spot: string, label: string): Texture {
  return colour(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = base;
    g.fillRect(0, 0, w, w);
    g.translate(c, c);
    if (spot !== base)
      for (let i = 0; i < 6; i++) {
        g.fillStyle = spot;
        g.fillRect(-18, -c, 36, 34);
        g.rotate(Math.PI / 3);
      }
    g.strokeStyle = "rgba(0,0,0,0.3)";
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, c * 0.7, 0, 7);
    g.stroke();
    g.fillStyle = spot === base ? "#1c1c1c" : "#fffaf0";
    g.font = `800 ${label.length > 4 ? 40 : 60}px Georgia, serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, 0, 4);
  });
}

/** If a card's picture cannot be loaded (offline before it was cached), its name in print. */
export const plainFace = (label: string): Texture =>
  colour(CW, CH, (g, w, h) => {
    stock(g, w, h);
    g.fillStyle = "#1a1d24";
    g.font = `800 ${w * 0.4}px Georgia, serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, w / 2, h / 2);
  });
