import type { CardSkinId } from "@/credits/catalog";

/** Card backs drawn with a 2D pen, apart from the 3D code, so that the store shows the very same picture. */

const corner = (w: number) => w * 0.052;

/** Card stock: off-white with rounded corners; outside the corners stays transparent. */
export function stock(g: CanvasRenderingContext2D, w: number, h: number) {
  g.beginPath();
  g.roundRect(0, 0, w, h, corner(w));
  g.clip();
  g.fillStyle = "#f6f3ea";
  g.fillRect(0, 0, w, h);
}

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** A casino back: wine red, fine engraved lattice with a rosette. */
const casino: Draw = (g, w, h) => {
  g.fillStyle = "#7d1420";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(250,232,214,0.62)";
  g.lineWidth = w * 0.0033;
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
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      g.beginPath();
      g.arc(x, y + step / 2, w * 0.0051, 0, 7);
      g.fill();
    }
  const R = w * 0.27;
  g.save();
  g.translate(w / 2, h / 2);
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
  g.lineWidth = w * 0.0098;
  g.beginPath();
  g.arc(0, 0, R * 1.06, 0, 7);
  g.stroke();
  g.restore();
};

/** A star with `n` points, its first one up. */
function star(g: CanvasRenderingContext2D, x: number, y: number, R: number, r: number, n: number) {
  g.beginPath();
  for (let i = 0; i < 2 * n; i++) {
    const a = (i * Math.PI) / n - Math.PI / 2;
    const d = i % 2 ? r : R;
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
  g.fill();
}

/** Night sky: a crescent in a ring, stars around it. The same either way up, as a real back must be. */
const midnight: Draw = (g, w, h) => {
  const sky = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h * 0.6);
  sky.addColorStop(0, "#4a3a9c");
  sky.addColorStop(1, "#130d33");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const silver = "#dcd9f5";
  for (let half = 0; half < 2; half++) {
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(half * Math.PI);
    g.fillStyle = silver;
    for (const [x, y, s] of [[-0.3, -0.56, 0.05], [0.28, -0.5, 0.034], [0.02, -0.6, 0.026], [-0.14, -0.43, 0.022], [0.35, -0.3, 0.045], [-0.36, -0.27, 0.028], [0.17, -0.35, 0.018], [-0.38, -0.06, 0.02]])
      star(g, x * w, y * w, s * w, s * w * 0.28, 4);
    g.strokeStyle = "rgba(220,217,245,0.35)";
    g.lineWidth = w * 0.006;
    for (const r of [0.34, 0.37]) {
      g.beginPath();
      g.arc(0, 0, w * r, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
    }
    // A crescent above the star, and one below.
    g.beginPath();
    g.arc(0, -w * 0.19, w * 0.1, 0.35, 5.0);
    g.arc(w * 0.05, -w * 0.215, w * 0.083, 4.62, 0.72, true);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.fillStyle = "#f3d98b";
  star(g, w / 2, h / 2, w * 0.055, w * 0.018, 8);
};

/** Black and gold: fans like those of the 1920s, a diamond in the middle. */
const royal: Draw = (g, w, h) => {
  g.fillStyle = "#15161a";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#c9a24a";
  const r = w / 6;
  // From the top down: each row covers the lower half of the one above.
  for (let row = 0, y = 0; y < h + r; y += r / 2, row++)
    for (let x = row % 2 ? r : 0; x <= w + r; x += 2 * r) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = "#15161a";
      g.fill();
      for (const k of [1, 0.72, 0.44]) {
        g.lineWidth = w * (k === 1 ? 0.007 : 0.004);
        g.beginPath();
        g.arc(x, y, r * k, 0, 7);
        g.stroke();
      }
    }
  g.save();
  g.translate(w / 2, h / 2);
  for (const [k, fill] of [[1, "#15161a"], [0.84, "#c9a24a"], [0.76, "#15161a"]] as const) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, -w * 0.38 * k);
    g.lineTo(w * 0.27 * k, 0);
    g.lineTo(0, w * 0.38 * k);
    g.lineTo(-w * 0.27 * k, 0);
    g.closePath();
    g.fill();
  }
  // A crown each way up.
  g.fillStyle = "#e9c873";
  for (let half = 0; half < 2; half++) {
    g.rotate(Math.PI);
    g.beginPath();
    for (const [x, y] of [[-0.095, -0.035], [-0.11, -0.135], [-0.05, -0.085], [0, -0.17], [0.05, -0.085], [0.11, -0.135], [0.095, -0.035]]) g.lineTo(x * w, y * w);
    g.closePath();
    g.fill();
  }
  g.restore();
};

const ART: Record<CardSkinId, { draw: Draw; line: string }> = {
  "midnight-card": { draw: midnight, line: "rgba(220,217,245,0.85)" },
  "royal-card": { draw: royal, line: "#e9c873" },
};

/** A card's back with its white border; null is the default one. */
export function drawCardBack(g: CanvasRenderingContext2D, w: number, h: number, skin: CardSkinId | null) {
  const { draw, line } = skin ? ART[skin] : { draw: casino, line: "rgba(250,232,214,0.9)" };
  stock(g, w, h);
  const m = w * 0.065;
  g.beginPath();
  g.roundRect(m, m, w - 2 * m, h - 2 * m, corner(w) * 0.6);
  g.clip();
  draw(g, w, h);
  g.strokeStyle = line;
  g.lineWidth = w * 0.0118;
  const inset = m + w * 0.0177;
  g.beginPath();
  g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, corner(w) * 0.4);
  g.stroke();
}
