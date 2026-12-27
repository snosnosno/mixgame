import type { Object3D, PerspectiveCamera } from "three";
import type { Vec } from "@/dealing/pitch";
import type { View } from "./camera";
import { smooth } from "./ease";

export const between = (a: View, b: View, u: number): View => ({ position: a.position.clone().lerp(b.position, u), target: a.target.clone().lerp(b.target, u) });

/** Steps of a flat thing, like the button, across the cloth. */
export function slide(o: Object3D, to: Vec): (u: number) => void {
  const from = o.position.clone();
  return (u) => o.position.lerpVectors(from, { x: to.x, y: 0.4, z: to.z }, smooth(u));
}

/** The dealer's eye, which leans from one view of the table to the next. */
export class Eye {
  private now: View | null = null;
  private goal: View | null = null;

  /** There at once. */
  set(view: View) {
    this.now = this.goal = view;
  }

  /** Steps from here to `view`; they stop counting when it looks elsewhere. */
  lean(view: View): (u: number) => void {
    const from = this.now ?? view;
    this.goal = view;
    return (u) => {
      if (this.goal === view) this.now = between(from, view, smooth(u));
    };
  }

  look(camera: PerspectiveCamera) {
    if (!this.now) return;
    camera.position.copy(this.now.position);
    camera.lookAt(this.now.target);
    camera.updateMatrixWorld();
  }
}
