import { BufferAttribute, Group, Mesh, MeshPhysicalMaterial, PlaneGeometry, type Texture } from "three";
import { CARD } from "@/dealing/layout";

const NX = 8;
const NZ = 12;

/** Plastic-coated paper: a soft sheen that slides over the card as it turns. */
export const cardMaterial = (map: Texture) =>
  new MeshPhysicalMaterial({ map, roughness: 0.58, specularIntensity: 0.5, clearcoat: 0.16, clearcoatRoughness: 0.45, alphaTest: 0.5, alphaToCoverage: true });

/**
 * One card that can flex. Lies in the xz plane; `rotation.z` 0 is face up, π face down, then
 * `rotation.x` tips it and `rotation.y` turns it on the table.
 */
export class Card3D extends Group {
  private readonly sheets: PlaneGeometry[];
  private readonly face: Mesh<PlaneGeometry, MeshPhysicalMaterial>;
  private long = 0;
  private wide = 0;

  constructor(
    readonly code: string,
    face: MeshPhysicalMaterial,
    back: MeshPhysicalMaterial,
  ) {
    super();
    this.rotation.order = "YXZ";
    this.rotation.z = Math.PI;
    this.sheets = [1, -1].map((side) => {
      const g = new PlaneGeometry(CARD.w, CARD.h, NX, NZ);
      g.rotateX((-side * Math.PI) / 2);
      g.translate(0, (side * CARD.t) / 2, 0);
      return g;
    });
    this.face = new Mesh(this.sheets[0], face);
    const reverse = new Mesh(this.sheets[1], back);
    for (const m of [this.face, reverse]) {
      m.castShadow = true;
      m.receiveShadow = true;
      this.add(m);
    }
  }

  setFace(m: MeshPhysicalMaterial) {
    this.face.material = m;
  }

  /** Lift of the ends (`long`) and of the sides (`wide`) above the middle, in cm; `up` is the side facing up (1 the face). */
  flex(long: number, wide = 0, up = Math.cos(this.rotation.z) >= 0 ? 1 : -1) {
    if (Math.abs(long - this.long) < 0.004 && Math.abs(wide - this.wide) < 0.004) return;
    this.long = long;
    this.wide = wide;
    this.sheets.forEach((g, k) => {
      const pos = g.getAttribute("position") as BufferAttribute;
      const base = ((k === 0 ? 1 : -1) * CARD.t) / 2;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / (CARD.w / 2);
        const v = pos.getZ(i) / (CARD.h / 2);
        pos.setY(i, base + up * (long * v * v + wide * u * u));
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
    });
  }

  dispose() {
    this.sheets.forEach((g) => g.dispose());
  }
}
