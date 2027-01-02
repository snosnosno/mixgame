import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { isCardSkinId, isChipSkinId, isTableSkinId, isThemeId, type CardSkinId, type ChipSkinId, type ThemeId } from "@/credits/catalog";
import { CARD, JUMBO } from "@/dealing/layout";
import { feltArt, picture, skinArt } from "../skinArt";
import { drawCardBack, stock } from "./cardBackArt";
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
    // Faint: of a card under another a sliver of it stays in sight, and must not read as one more suit.
    g.globalAlpha = 0.14;
    suit(w * 0.46, h * 0.46, w * 0.48);
  });

/** Draws on a texture's own canvas again, and shows it. */
function redraw(t: CanvasTexture, draw: Draw, shown: () => void) {
  const el = t.image as HTMLCanvasElement;
  draw(el.getContext("2d")!, el.width, el.height);
  t.needsUpdate = true;
  shown();
}

/** The back in the card skin picked (`paintCards`), or the casino one. `shown`: a skin's picture has come later. */
export function cardBack(shown: () => void): Texture {
  const skin = cardSkin();
  const draw = (img: HTMLImageElement | null): Draw => (g, w, h) => drawCardBack(g, w, h, skin, img);
  const t: CanvasTexture = colour(CW, CH, draw(skin && picture(skinArt(skin), (img) => redraw(t, draw(img), shown))));
  return t;
}
export function cardSkin(): CardSkinId | null {
  const id = document.documentElement.dataset.cards;
  return isCardSkinId(id) ? id : null;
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
  "midnight-table": { light: "#3b2a78", dark: "#150f38", frame: "#241a55", sheen: "#8a78d8", desk: "#2c205f" },
  "royal-table": { light: "#2f3136", dark: "#101114", frame: "#1b1c20", sheen: "#8c8472", desk: "#24262a" },
  "dancheong-table": { light: "#17614f", dark: "#082b26", frame: "#0f4439", sheen: "#5aa893", desk: "#145345" },
  "neon-table": { light: "#23202f", dark: "#08070d", frame: "#14121d", sheen: "#5f7f9c", desk: "#1a1824" },
  "blossom-table": { light: "#c07a8c", dark: "#7d4455", frame: "#985a6b", sheen: "#e6aebb", desk: "#8d4659" },
  "ocean-table": { light: "#125c70", dark: "#062a3a", frame: "#0c4152", sheen: "#5aa3b8", desk: "#104e61" },
};
/** The theme the page is painted in (`paintTheme`), also while one is only previewed. */
export function clothTheme(): keyof typeof CLOTH {
  const id = document.documentElement.dataset.theme;
  return isThemeId(id) ? id : "felt";
}
export const clothColours = () => CLOTH[clothTheme()];

/** Woven speed cloth with the betting line and the house name printed on, or a table skin's own picture (`shown`: it has come later). `bare`: without the name, where cards to be read would lie on it. */
export function felt(rx: number, rz: number, marks: readonly { x: number; z: number }[], size: { w: number; h: number }, shown: () => void, bare = false): Texture {
  const cloth = clothColours();
  const skin = clothTheme();
  const w = 2048;
  const h = Math.round((w * rz) / rx);
  const print = (g: CanvasRenderingContext2D, img: HTMLImageElement) => {
    // Within the betting line, in its own proportions.
    const pw = Math.min(w * 0.46, (h * 0.4 * img.naturalWidth) / img.naturalHeight);
    const ph = (pw * img.naturalHeight) / img.naturalWidth;
    g.globalAlpha = 0.85;
    g.drawImage(img, (w - pw) / 2, (h - ph) / 2, pw, ph);
    g.globalAlpha = 1;
  };
  const t: CanvasTexture = colour(w, h, (g) => {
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
    if (isTableSkinId(skin)) {
      const img = picture(feltArt(skin), (late) => redraw(t, (again) => print(again, late), shown));
      if (img) print(g, img);
      return;
    }
    if (bare) return;
    g.fillStyle = "rgba(236,205,132,0.34)";
    g.textAlign = "center";
    g.textBaseline = "middle";
    // Fits inside the betting line on the narrow table too.
    g.font = `700 ${(w / (2 * rx)) * Math.min(3.1, rx * 0.047)}px Georgia, serif`;
    g.fillText("D E A L E R   M A S T E R", w / 2, h * 0.375);
  });
  return t;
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

/** The chip skin picked (`paintChips`). */
export function chipSkin(): ChipSkinId | null {
  const id = document.documentElement.dataset.chips;
  return isChipSkinId(id) ? id : null;
}
/** The middle of a chip in a skin: its ground, and a small sign over the value. */
const INLAY: Record<ChipSkinId, { ground: string; sign: string }> = {
  "midnight-chip": { ground: "#1a1240", sign: "M6 -16A16 16 0 1 0 15 7A13 13 0 1 1 6 -16Z" },
  "royal-chip": { ground: "#121317", sign: "M-17 12L-21 -10L-9 -1L0 -16L9 -1L21 -10L17 12Z" },
  "dancheong-chip": { ground: "#0d4a3e", sign: "M0 -18C8 -8 8 4 0 12C-8 4 -8 -8 0 -18ZM-20 -8C-8 -6 -2 4 -1 13C-13 12 -20 4 -20 -8ZM20 -8C8 -6 2 4 1 13C13 12 20 4 20 -8Z" },
  "neon-chip": { ground: "#0b0a12", sign: "M-17 -18L-7 -9H7L17 -18V4C17 18 -17 18 -17 4Z" },
  "blossom-chip": { ground: "#8a4257", sign: "M0 -3C-9 -10 -6 -19 0 -15C6 -19 9 -10 0 -3C8 -11 18 -7 15 -1C19 5 9 8 0 -3C9 4 9 15 3 13C0 19 -5 10 0 -3C5 10 0 19 -3 13C-9 15 -9 4 0 -3C-9 8 -19 5 -15 -1C-18 -7 -8 -11 0 -3Z" },
  "ocean-chip": { ground: "#0a3c4e", sign: "M0 -20L5 -5L20 0L5 5L0 20L-5 5L-20 0L-5 -5Z" },
};

/** Face of a chip, or of the dealer button when `label` is long. */
export function chipFace(base: string, spot: string, label: string, skin: ChipSkinId | null = null): Texture {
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
    g.beginPath();
    g.arc(0, 0, c * 0.7, 0, 7);
    if (skin) {
      g.fillStyle = INLAY[skin].ground;
      g.fill();
      g.strokeStyle = spot;
      g.lineWidth = 7;
      g.stroke();
      g.fillStyle = spot;
      g.save();
      g.translate(0, -44);
      g.scale(1.25, 1.25);
      g.fill(new Path2D(INLAY[skin].sign));
      g.restore();
    } else {
      g.strokeStyle = "rgba(0,0,0,0.3)";
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = spot === base ? "#1c1c1c" : "#fffaf0";
    }
    g.font = `800 ${label.length > 4 ? 40 : 60}px Georgia, serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, 0, skin ? 20 : 4);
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
