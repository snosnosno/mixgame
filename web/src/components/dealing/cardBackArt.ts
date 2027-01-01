import type { CardSkinId } from "@/credits/catalog";

/** Card backs on a 2D canvas: the house one drawn here, those of the skins from their pictures. */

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

/** A card's back: the house one, or a skin's picture (its ground stays plain while `picture` is still on its way). */
export function drawCardBack(g: CanvasRenderingContext2D, w: number, h: number, skin: CardSkinId | null, picture: HTMLImageElement | null) {
  g.save();
  stock(g, w, h);
  const m = w * (skin ? 0.045 : 0.065);
  g.beginPath();
  g.roundRect(m, m, w - 2 * m, h - 2 * m, corner(w) * 0.6);
  g.clip();
  if (skin) {
    g.fillStyle = "#15161a";
    g.fillRect(0, 0, w, h);
    if (picture) g.drawImage(picture, m, m, w - 2 * m, h - 2 * m);
  } else {
    casino(g, w, h);
    g.strokeStyle = "rgba(250,232,214,0.9)";
    g.lineWidth = w * 0.0118;
    const inset = m + w * 0.0177;
    g.beginPath();
    g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, corner(w) * 0.4);
    g.stroke();
  }
  g.restore();
}
