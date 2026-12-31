import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { betSpot, stackSpot, studLayout, tableLayout, type TableLayout } from "@/dealing/layout";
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

describe("a bet to be read out", () => {
  const at = (l: TableLayout, bet: { x: number; z: number }, w: number, h: number, tall: boolean) => {
    const { position, target } = buildViews(l, w / h, h, tall, [], [], [bet, bet]).bet;
    const cam = newCamera();
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    cam.position.copy(position);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const p = new Vector3(bet.x, 0, bet.z).project(cam);
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
  };

  it("lies over the panel upright, and to the left of it on a wide screen, whoever bets", () => {
    for (let seat = 0; seat < 8; seat++) {
      for (const [w, h] of [[390, 780], [375, 600]] as const) {
        const l = tableLayout(8, true, 0, 1);
        const p = at(l, betSpot(l, seat), w, h, true);
        expect(p.y).toBeGreaterThan(100);
        expect(p.y).toBeLessThan(h - 285);
      }
      for (const [w, h] of [[844, 330], [800, 504], [1216, 700]] as const) {
        const l = tableLayout(8, false, 0, 1);
        const p = at(l, betSpot(l, seat), w, h, false);
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(w / 2 - 80);
        expect(p.y).toBeGreaterThan(52);
        expect(p.y).toBeLessThan(h - 60);
      }
    }
  });
});
