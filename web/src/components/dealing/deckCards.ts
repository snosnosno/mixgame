import { BatchedMesh, CanvasTexture, Euler, Matrix4, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { prettyCard } from "@/poker/core/cards";
import { CARD } from "@/dealing/layout";
import type { Pose } from "@/dealing/shuffle";
import { cardMaterial } from "./card";
import { cardFace, plainFace } from "./textures";

/** Suit by suit, as a new deck comes out of the box. */
const CODES = ["S", "H", "C", "D"].flatMap((suit) => ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"].map((rank) => rank + suit));
const COLS = 13;
const ROWS = 5;
const CELL = { w: 240, h: Math.round((240 * CARD.h) / CARD.w), gap: 8 };
const [W, H] = [COLS * (CELL.w + CELL.gap), ROWS * (CELL.h + CELL.gap)];
const BACK = 52;

const corner = (cell: number) => ({ x: (cell % COLS) * (CELL.w + CELL.gap) + CELL.gap / 2, y: Math.floor(cell / COLS) * (CELL.h + CELL.gap) + CELL.gap / 2 });

/** One side of a card, showing its cell of the shared picture. */
function side(cell: number, up: 1 | -1) {
  const g = new PlaneGeometry(CARD.w, CARD.h);
  g.rotateX((-up * Math.PI) / 2);
  g.translate(0, (up * CARD.t) / 2, 0);
  const uv = g.getAttribute("uv");
  const { x, y } = corner(cell);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * CELL.w) / W, 1 - (y + (1 - uv.getY(i)) * CELL.h) / H);
  return g;
}

/** All the cards of a deck apart, drawn in one go: one picture holds every face and the back, so a phone can keep up. */
export class DeckCards extends BatchedMesh {
  private readonly codes: readonly string[];
  private readonly ids: number[];
  private readonly picture: CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private gone = false;

  constructor(back: Texture, deck: readonly string[]) {
    const el = document.createElement("canvas");
    [el.width, el.height] = [W, H];
    const g = el.getContext("2d");
    if (!g) throw new Error("No 2D canvas");
    const picture = new CanvasTexture(el);
    picture.colorSpace = SRGBColorSpace;
    picture.anisotropy = 8;
    super(deck.length, deck.length * 8, deck.length * 12, cardMaterial(picture));
    this.g = g;
    this.picture = picture;
    this.castShadow = true;
    this.receiveShadow = true;
    this.frustumCulled = false;
    this.paint(BACK, back);
    this.codes = CODES.filter((c) => deck.includes(c));
    this.ids = this.codes.map((_, i) => {
      const both = [side(i, 1), side(BACK, -1)];
      const card = mergeGeometries(both);
      const id = this.addInstance(this.addGeometry(card));
      for (const x of [...both, card]) x.dispose();
      return id;
    });
  }

  private paint(cell: number, from: Texture) {
    const { x, y } = corner(cell);
    this.g.drawImage(from.image as HTMLCanvasElement, x, y, CELL.w, CELL.h);
  }

  /** Only the ribbon shows faces. A few at a time, so a phone never holds all the big pictures at once. */
  async loadFaces(ready: () => void) {
    const blank = plainFace("");
    this.codes.forEach((_, i) => this.paint(i, blank));
    blank.dispose();
    for (let i = 0; i < this.codes.length && !this.gone; i += 6) {
      const some = await Promise.all(this.codes.slice(i, i + 6).map((code) => cardFace(code).catch(() => plainFace(prettyCard(code)))));
      some.forEach((face, k) => {
        this.paint(i + k, face);
        face.dispose();
      });
    }
    if (this.gone) return;
    this.picture.needsUpdate = true;
    ready();
  }

  setPose(card: number, p: Pose) {
    this.setMatrixAt(this.ids[card], new Matrix4().compose(new Vector3(p.x, p.y, p.z), new Quaternion().setFromEuler(new Euler(p.pitch, p.yaw, p.roll, "YXZ")), new Vector3(1, 1, 1)));
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.picture.dispose();
    (this.material as ReturnType<typeof cardMaterial>).dispose();
    super.dispose();
  }
}
