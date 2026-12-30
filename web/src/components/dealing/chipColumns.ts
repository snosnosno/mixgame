import { InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { CHIP } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { CHIP_KINDS, type chipLook, type chipShape } from "./chipKinds";

/** The table plays with the four small ones; a big pot may be cut in 25,000 chips. */
export const KINDS = CHIP_KINDS.slice(0, 4);
const GAP = 4.05;
/** Columns of a pile stand close together, the first in the middle. */
export const CLUSTER: readonly Vec[] = [[0, 0], [1, 0], [0.5, -0.87], [-0.5, -0.87], [-1, 0], [-0.5, 0.87], [0.5, 0.87], [1.5, -0.87]].map(([x, z]) => ({ x: x * GAP, z: z * GAP }));
const UP = new Vector3(0, 1, 0);

/** Chips on top of one another: their kinds, from the bottom. */
export type Column = { at: Vec; kinds: number[] };
export const repeat = (kind: number, n: number) => Array.from({ length: n }, () => kind);

/** The fewest chips, biggest first (the bottom of a stack). */
export function fewest(amount: number): number[] {
  let left = amount;
  return [3, 2, 1, 0].flatMap((k) => {
    const n = Math.floor(left / KINDS[k].value);
    left -= n * KINDS[k].value;
    return repeat(k, n);
  });
}

export const cut = (kinds: number[], high: number) => Array.from({ length: Math.ceil(kinds.length / high) }, (_, i) => kinds.slice(i * high, (i + 1) * high));
export const cluster = (columns: number[][]): Column[] => columns.map((kinds, i) => ({ kinds, at: CLUSTER[i % CLUSTER.length] }));
export const betColumns = (amount: number) => cluster(cut(fewest(amount), 14));

/** The chips of `columns`, one mesh for each kind. */
export const columnMeshes = (columns: readonly Column[], shape: ReturnType<typeof chipShape>, looks: readonly ReturnType<typeof chipLook>[]): InstancedMesh[] =>
  CHIP_KINDS.flatMap((_, k) => {
    const spots = columns.flatMap(({ at, kinds }) => kinds.flatMap((kind, i) => (kind === k ? [{ at, i }] : [])));
    if (spots.length === 0) return [];
    const mesh = new InstancedMesh(shape, looks[k], spots.length);
    spots.forEach(({ at, i }, n) => {
      // Uneven like chips put down by hand, but the same every time it is drawn.
      const wobble = (m: number) => (((i * 37 + k * 11 + m) % 9) / 9 - 0.5) * 0.16;
      mesh.setMatrixAt(n, new Matrix4().compose(new Vector3(at.x + wobble(1), CHIP.h * (i + 0.5), at.z + wobble(5)), new Quaternion().setFromAxisAngle(UP, i * 1.7 + k), new Vector3(1, 1, 1)));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return [mesh];
  });
