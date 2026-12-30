import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { stackSpot, studLayout, tableLayout, type TableLayout } from "@/dealing/layout";
import { buildViews, newCamera } from "./camera";

/** Heights (px from the top) of the seats' outer ends on an upright screen of `w` by `h`. */
function heights(l: TableLayout, w: number, h: number) {
  const { position, target } = buildViews(l, w / h, h, true, [], []).table;
  const cam = newCamera();
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  cam.position.copy(position);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  return l.seats.map((s, i) => {
    const at = l.stud ? stackSpot(l, i) : { x: s.x + l.out[i].x * 7, z: s.z + l.out[i].z * 7 };
    return ((1 - new Vector3(at.x, 0, at.z).project(cam).y) / 2) * h;
  });
}

const SCREENS = [[402, 716], [390, 600], [375, 496], [768, 960]] as const;
const TABLES = [...[2, 3, 4, 5, 6, 7, 8].map((n) => [`${n} players`, tableLayout(n, true, 0, 1)] as const), ...[2, 5, 7].map((n) => [`stud, ${n} players`, studLayout(n, true)] as const)];

describe("the table on an upright screen", () => {
  it.each(TABLES)("keeps every seat under the text and over the buttons: %s", (_, l) => {
    for (const [w, h] of SCREENS) {
      const ys = heights(l, w, h);
      expect(Math.min(...ys)).toBeGreaterThan(145);
      expect(Math.max(...ys)).toBeLessThan(h - 95);
    }
  });

  it("hangs at the top of a tall screen: the room that is left is below", () => {
    const ys = heights(tableLayout(5, true, 0, 1), 402, 716);
    expect(Math.min(...ys)).toBeLessThan(175);
    expect(Math.max(...ys)).toBeLessThan(716 * 0.7);
  });
});
