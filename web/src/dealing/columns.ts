import type { Vec } from "./pitch";

const GAP = 4.05;
/** Columns of a pile stand close together, the first in the middle. */
export const CLUSTER: readonly Vec[] = [[0, 0], [1, 0], [0.5, -0.87], [-0.5, -0.87], [-1, 0], [-0.5, 0.87], [0.5, 0.87], [1.5, -0.87]].map(([x, z]) => ({ x: x * GAP, z: z * GAP }));

/** Chips cut into columns of at most `high`. */
export const cut = <T>(chips: readonly T[], high: number): T[][] => Array.from({ length: Math.ceil(chips.length / high) }, (_, i) => chips.slice(i * high, (i + 1) * high));
