import { Color, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type MeshStandardMaterial } from "three";
import { CHIP } from "@/dealing/layout";
import { sameChips, type ChipLot } from "@/dealing/quiz/lots";
import type { Vec } from "@/dealing/pitch";
import { CHIP_KINDS, chipLook, chipShape } from "../dealing/chipKinds";

/** Chips in the hand: the top `n` of a colour in a place. */
export interface Held {
  place: string;
  value: number;
  n: number;
}

interface Chip {
  place: string;
  value: number;
  at: Vector3;
  goal: Vector3;
  dim: boolean;
}

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
const PLAIN = new Color(1, 1, 1);
const DIM = new Color(0.22, 0.22, 0.22);
/** How high the hand carries chips, and how high a chip rises over the others on its way (cm). */
const CARRIED = 5;
const HOP = { most: 6, share: 0.35 };
/** Meshes are made for this many chips at a time. */
const ROOM = 32;

/** The chips of a question. Each goes on its own from one place to the next. */
export class ChipFlock extends Group {
  private readonly shape = chipShape();
  private readonly looks = CHIP_KINDS.map(chipLook);
  private readonly meshes: (InstancedMesh | null)[] = CHIP_KINDS.map(() => null);
  private chips: Chip[] = [];
  private held: Held | null = null;
  private hand: Vec = { x: 0, z: 0 };

  /** `still`: the table was laid out anew, and what lies there is simply there. */
  aim(lots: readonly ChipLot[], still: boolean) {
    const want = lots.flatMap(({ place, chips, from, dim = false }) => chips.map((c) => ({ ...c, place, from, dim })));
    const same = sameChips(this.chips, want);
    const kept = new Set(same);
    const gone = this.chips.filter((_, i) => !kept.has(i));
    this.chips = want.map(({ place, value, x, y, z, from, dim }, k) => {
      // Uneven like chips put down by hand, but the same every time.
      const wobble = (m: number) => (((Math.round(y / CHIP.h) * 37 + value / 100 + m) % 9) / 9 - 0.5) * 0.14;
      const goal = new Vector3(x + wobble(1), y, z + wobble(5));
      const old = same[k] === null ? null : this.chips[same[k]];
      // Change comes from the chip that was broken.
      const broken = old || still ? undefined : gone.find((g) => g.place === place);
      const at = still ? goal.clone() : old ? old.at : broken ? broken.at.clone() : from ? new Vector3(from.x, y, from.z) : goal.clone();
      return { place, value, at, goal, dim };
    });
    this.draw();
  }

  /** What the hand holds, and where it is over the cloth. */
  hold(held: Held | null, hand: Vec = this.hand) {
    [this.held, this.hand] = [held, hand];
  }

  /** Every chip goes `share` of its way; true when all are there. */
  step(share: number): boolean {
    let there = true;
    const inHand = this.held ? this.chips.filter((c) => c.place === this.held!.place && c.value === this.held!.value).slice(-this.held.n) : [];
    for (const c of this.chips) {
      const k = inHand.indexOf(c);
      const goal = k < 0 ? c.goal : new Vector3(this.hand.x, CARRIED + k * CHIP.h, this.hand.z);
      c.at.lerp(goal, share);
      if (c.at.distanceTo(goal) < 0.02) c.at.copy(goal);
      else there = false;
    }
    this.draw();
    return there;
  }

  private draw() {
    CHIP_KINDS.forEach(({ value }, k) => {
      const own = this.chips.filter((c) => c.value === value);
      let mesh = this.meshes[k];
      if (own.length > (mesh?.instanceMatrix.count ?? 0)) {
        if (mesh) this.drop(mesh);
        mesh = new InstancedMesh(this.shape, this.looks[k], Math.ceil(own.length / ROOM) * ROOM);
        mesh.castShadow = mesh.receiveShadow = true;
        // Chips move away from where the mesh was first measured.
        mesh.frustumCulled = false;
        this.meshes[k] = mesh;
        this.add(mesh);
      }
      if (!mesh) return;
      mesh.count = own.length;
      own.forEach((c, i) => {
        const way = Math.hypot(c.at.x - c.goal.x, c.at.z - c.goal.z);
        const at = c.at.clone().setY(c.at.y + (this.held ? 0 : Math.min(way, HOP.most) * HOP.share));
        mesh.setMatrixAt(i, new Matrix4().compose(at, new Quaternion().setFromAxisAngle(UP, Math.PI / 2 + (Math.round(c.goal.y / CHIP.h - 0.5) % 5) * 0.35), ONE));
        mesh.setColorAt(i, c.dim ? DIM : PLAIN);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }

  private drop(mesh: InstancedMesh) {
    this.remove(mesh);
    mesh.dispose();
  }

  dispose() {
    for (const m of this.meshes) if (m) this.drop(m);
    this.shape.dispose();
    for (const m of this.looks.flat() as MeshStandardMaterial[]) {
      m.map?.dispose();
      m.dispose();
    }
    this.removeFromParent();
  }
}
