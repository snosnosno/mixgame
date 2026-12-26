import { Light, Mesh, type Group, type Material, type PlaneGeometry, type Scene, type Texture } from "three";

/** Frees the graphics memory of everything under `root`. */
export function dispose(root: Scene | Group) {
  root.traverse((o) => {
    // A lamp holds its shadow map.
    if (o instanceof Light) o.dispose();
    if (!(o instanceof Mesh)) return;
    (o.geometry as PlaneGeometry).dispose();
    for (const m of ([] as Material[]).concat(o.material as Material | Material[])) {
      for (const v of Object.values(m)) if (v && typeof v === "object" && "isTexture" in v) (v as Texture).dispose();
      m.dispose();
    }
  });
}
