import {
  AmbientLight,
  BufferAttribute,
  Color,
  Curve,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SpotLight,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { BUTTON_R, rim, buttonSpot, CARD, ZONE, zones, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { chipFace, clothColours, deckEdge, felt, grain } from "./textures";

class Ring extends Curve<Vector3> {
  constructor(
    private rx: number,
    private rz: number,
  ) {
    super();
  }
  getPoint(t: number, out = new Vector3()) {
    const { x, z } = rim(this.rx, this.rz, t * Math.PI * 2);
    return out.set(x, 0, z);
  }
}

function ellipse(rx: number, rz: number) {
  return new Shape(Array.from({ length: 240 }, (_, i) => rim(rx, rz, (i / 240) * Math.PI * 2)).map(({ x, z }) => new Vector2(x, z)));
}

/** Felt, wooden racetrack, padded rail and the dark floor around it. `marks`: the places printed on the cloth; `shown`: a skin's print has come later; `bare`: no name on the cloth. */
export function buildTable(l: TableLayout, shown: () => void, marks: readonly Vec[] = zones(l), bare = false): Group {
  const table = new Group();
  const cloth = new ShapeGeometry(ellipse(l.rx + 1, l.rz + 1), 96);
  const pos = cloth.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / (2 * (l.rx + 1)) + 0.5;
    uv[i * 2 + 1] = pos.getY(i) / (2 * (l.rz + 1)) + 0.5;
  }
  cloth.setAttribute("uv", new BufferAttribute(uv, 2));
  cloth.rotateX(-Math.PI / 2);
  const top = new Mesh(
    cloth,
    new MeshPhysicalMaterial({ map: felt(l.rx, l.rz, marks, ZONE, shown, bare), bumpMap: grain("cloth", 26), bumpScale: 0.8, roughness: 1, sheen: 0.22, sheenRoughness: 0.5, sheenColor: new Color(clothColours().sheen) }),
  );
  top.receiveShadow = true;

  const wood = new Mesh(new TubeGeometry(new Ring(l.rx + 1.6, l.rz + 1.6), 160, 1.5, 12, true), new MeshPhysicalMaterial({ color: "#2c1208", roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.16 }));
  wood.scale.y = 0.5;
  const leather = grain("leather", 1);
  leather.repeat.set(46, 5);
  const rail = new Mesh(new TubeGeometry(new Ring(l.rx + 8, l.rz + 8), 200, 5.6, 24, true), new MeshPhysicalMaterial({ color: "#0b0909", bumpMap: leather, bumpScale: 0.35, roughness: 0.5, specularIntensity: 0.55, clearcoat: 0.12, clearcoatRoughness: 0.42 }));
  rail.scale.y = 0.62;
  rail.position.y = 0.4;
  for (const m of [wood, rail]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  const floor = new Mesh(new PlaneGeometry(1200, 1200), new MeshStandardMaterial({ color: "#1a0d0c", roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -75;
  table.add(top, wood, rail, floor);
  return table;
}

/** One shaded lamp low over the table, so cards and chips throw real shadows, and a little fill. */
export function buildLights(l: TableLayout): Group {
  const lights = new Group();
  const lamp = new SpotLight("#ffe6c4", 3.3, 0, 0.78, 1, 0);
  lamp.position.set(-l.rx * 0.22, 128, -l.rz * 0.25);
  lamp.target.position.set(0, 0, l.rz * 0.1);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.near = 60;
  lamp.shadow.camera.far = 240;
  lamp.shadow.radius = 2.2;
  lamp.shadow.bias = -0.0002;
  lamp.shadow.normalBias = 0.02;
  lights.add(lamp, lamp.target, new AmbientLight("#8fa6c8", 0.12));
  return lights;
}

/** The stub: a block of card edges whose height follows the cards left. Its origin is the table. */
export function buildDeck(): Mesh {
  const [w, h, r] = [CARD.w / 2, CARD.h / 2, 0.33];
  const s = new Shape();
  s.moveTo(-w + r, -h).lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  const g = new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 5 });
  g.rotateX(-Math.PI / 2);
  const deck = new Mesh(g, [new MeshStandardMaterial({ color: "#f1ecdf", roughness: 0.7 }), new MeshStandardMaterial({ map: deckEdge(), roughness: 0.75 })]);
  deck.castShadow = true;
  deck.receiveShadow = true;
  return deck;
}

/** The dealer button in front of the cards of its seat. */
export function buildButton(l: TableLayout, button: number): Mesh {
  const lammer = new MeshPhysicalMaterial({ map: chipFace("#f5f1e6", "#f5f1e6", "DEALER"), roughness: 0.3, clearcoat: 0.7 });
  const disc = new Mesh(new CylinderGeometry(BUTTON_R, BUTTON_R, 0.8, 48), [new MeshPhysicalMaterial({ color: "#f5f1e6", roughness: 0.3, clearcoat: 0.7 }), lammer, lammer]);
  const { x, z } = buttonSpot(l, button);
  disc.position.set(x, 0.4, z);
  disc.rotation.y = Math.PI / 2;
  disc.castShadow = true;
  return disc;
}
