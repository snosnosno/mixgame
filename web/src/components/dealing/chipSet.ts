import { Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type MeshStandardMaterial } from "three";
import type { Row } from "@/dealing/chipWork";
import { CHIP } from "@/dealing/layout";
import { CHIP_KINDS, chipLook, chipShape } from "./chipKinds";

/** Where a chip belongs and how far it leans over. */
export interface Goal {
  at: Vector3;
  lean: number;
}
interface Chip {
  at: Vector3;
  goal: Vector3;
  /** It stays where it is until then (ms): the chips of a split leave the stack one after another. */
  start: number;
  /** Where it waits. */
  rest: Vector3;
  /** Its landing is still to be heard: the last of a round makes the piles level. */
  due: "chip" | "level" | null;
  /** How high it is carried over the others. */
  up: number;
  tilt: number;
  lean: number;
}

const ONE = new Vector3(1, 1, 1);
const turned = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z));

/** `n` chips on each other, uneven like chips put down by hand. */
export function column(x: number, z: number, n: number, seed: number, lift = 0): Goal[] {
  const wobble = (h: number, m: number) => (((h * 37 + seed * 11 + m) % 9) / 9 - 0.5) * 0.14;
  return Array.from({ length: n }, (_, h) => ({ at: new Vector3(x + wobble(h, 1), CHIP.h * (h + 0.5) + lift, z + wobble(h, 5)), lean: 0 }));
}

/** The chips of some rows, each on its way to its place. */
export class ChipSet extends Group {
  private readonly shape = chipShape();
  private meshes: InstancedMesh[] = [];
  chips: Chip[][] = [];

  /** Other chips; `from`: they come from this far beside their places. */
  build(rows: readonly Row[], goals: readonly Goal[][], from = new Vector3()) {
    this.empty();
    this.meshes = rows.map((r) => {
      const m = new InstancedMesh(this.shape, chipLook(CHIP_KINDS.find((k) => k.value === r.value)!), r.left + r.piles.reduce((a, b) => a + b, 0));
      m.castShadow = m.receiveShadow = true;
      // Chips move away from where the mesh was first measured.
      m.frustumCulled = false;
      this.add(m);
      return m;
    });
    this.chips = goals.map((row) => row.map(({ at, lean }) => ({ at: at.clone().add(from), goal: at, start: 0, rest: at, due: null, up: 0, tilt: lean, lean })));
  }

  aim(goals: readonly Goal[][]) {
    goals.forEach((row, i) =>
      row.forEach(({ at, lean }, j) => {
        this.chips[i][j].goal = at;
        this.chips[i][j].lean = lean;
      }),
    );
  }

  /** Everything a step nearer to its place, `share` of the way. `far`: the most that is left (cm). `lands`: what is heard now. */
  step(now: number, share: number): { far: number; lands: Chip["due"] } {
    let far = 0;
    let lands: Chip["due"] = null;
    this.chips.forEach((row, i) => {
      row.forEach((c, j) => {
        const waits = c.start > now;
        c.at.lerp(waits ? c.rest : c.goal, share);
        c.tilt += (c.lean - c.tilt) * share;
        const d = c.at.distanceTo(c.goal);
        // Carried over the other chips, not through them.
        c.up += ((waits ? 0 : Math.min(d, 6) * 0.35) - c.up) * share;
        if (c.due && !waits && d < CHIP.h * 2) {
          if (lands !== "level") lands = c.due;
          c.due = null;
        }
        far = Math.max(far, d, c.up);
        this.meshes[i].setMatrixAt(j, new Matrix4().compose(c.at.clone().setY(c.at.y + c.up), turned(0, 0, c.tilt).multiply(turned(0, c.lean ? 0 : j * 1.7, 0)), ONE));
      });
      this.meshes[i].instanceMatrix.needsUpdate = true;
    });
    return { far, lands };
  }

  private empty() {
    for (const m of this.meshes) {
      m.removeFromParent();
      m.dispose();
      for (const x of m.material as MeshStandardMaterial[]) {
        x.map?.dispose();
        x.dispose();
      }
    }
    this.meshes = [];
  }

  dispose() {
    this.empty();
    this.shape.dispose();
    this.removeFromParent();
  }
}
