import {
  AmbientLight,
  BufferAttribute,
  Color,
  Curve,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  MathUtils, Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  SpotLight,
  TubeGeometry,
  Vector3,
} from "three";
import { betSpot, CARD, CHIP, type TableLayout } from "@/dealing/layout";
import { chipEdge, chipFace, deckEdge, felt, grain } from "./textures";

class Ring extends Curve<Vector3> {
  constructor(
    private rx: number,
    private rz: number,
  ) {
    super();
  }
  getPoint(t: number, out = new Vector3()) {
    const a = t * Math.PI * 2;
    return out.set(Math.cos(a) * this.rx, 0, Math.sin(a) * this.rz);
  }
}

function ellipse(rx: number, rz: number) {
  const s = new Shape();
  s.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false);
  return s;
}

/** Felt, wooden racetrack, padded rail and the dark floor around it. */
export function buildTable(l: TableLayout): Group {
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
    new MeshPhysicalMaterial({ map: felt(l.rx, l.rz), bumpMap: grain("cloth", 26), bumpScale: 0.8, roughness: 1, sheen: 0.22, sheenRoughness: 0.5, sheenColor: new Color("#3f8f6a") }),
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
  floor.receiveShadow = true;
  table.add(top, wood, rail, floor);
  return table;
}

/** One shaded lamp low over the table, so cards and chips throw real shadows, and a little fill. */
export function buildLights(l: TableLayout): Group {
  const lights = new Group();
  const lamp = new SpotLight("#ffe6c4", 3.3, 0, l.rx > 60 ? 0.78 : 0.62, 1, 0);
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

const CHIP_KINDS = [
  { base: "#1d1d20", spot: "#e8e2d2", label: "100" },
  { base: "#5b2a86", spot: "#f0d9ff", label: "500" },
  { base: "#c98a13", spot: "#fff3cf", label: "1K" },
  { base: "#a3222b", spot: "#ffe6dc", label: "5K" },
] as const;

const CHIP_SHAPE = () => new CylinderGeometry(CHIP.r, CHIP.r, CHIP.h * 0.97, 40);

function chipMesh(kind: number, count: number, shape = CHIP_SHAPE()): InstancedMesh {
  const { base, spot, label } = CHIP_KINDS[kind];
  const face = new MeshStandardMaterial({ map: chipFace(base, spot, label), roughness: 0.62 });
  const mesh = new InstancedMesh(shape, [new MeshStandardMaterial({ map: chipEdge(base, spot), roughness: 0.62 }), face, face], count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Where a player's stack of one kind stands, behind the cards. */
const stackSpot = (l: TableLayout, seat: number, kind: number) => {
  const [s, o] = [l.seats[seat], l.out[seat]];
  return { x: s.x + o.x * 8.2 - o.z * (kind - 1.5) * 4.2, z: s.z + o.z * 8.2 + o.x * (kind - 1.5) * 4.2 };
};
const stackHeight = (seat: number, kind: number) => 5 + ((seat * 7 + kind * 5) % 11);

/** The burn cards slide under the pot, so its chips stand a card's breadth above the cloth. */
const POT_LIFT = 0.16;
const POT_PILES = [
  { x: -2.1, z: 1 },
  { x: 2.1, z: 1 },
  { x: 0, z: -2.6 },
];

export interface Bets {
  mesh: InstancedMesh;
  /** 0: only the blinds are out; about halfway everybody has called; 1: it is all in the pot. */
  gather: (u: number) => void;
}

/** The chips of the first round of betting: two from every player. */
export function buildBets(l: TableLayout, button: number): Bets {
  const players = l.seats.length;
  // Heads-up the button posts the small blind (house rules).
  const small = players === 2 ? button : (button + 1) % players;
  const posted = (seat: number) => (seat === small ? 1 : seat === (small + 1) % players ? 2 : 0);
  const chips = l.seats.flatMap((_, seat) =>
    [0, 1].map((k) => {
      const i = seat * 2 + k;
      const [home, bet, pile] = [stackSpot(l, seat, 0), betSpot(l, seat), POT_PILES[i % 3]];
      const front = new Vector3(bet.x, CHIP.h * (k + 0.5), bet.z);
      return {
        from: k < posted(seat) ? front : new Vector3(home.x, CHIP.h * (stackHeight(seat, 0) + 1.5 - k), home.z),
        front,
        pot: new Vector3(l.pot.x + pile.x, POT_LIFT + CHIP.h * (Math.floor(i / 3) + 0.5), l.pot.z + pile.z),
        turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i * 1.7),
      };
    }),
  );
  const mesh = chipMesh(0, chips.length);
  // The chips travel; the bounds measured on the first frame would hide them.
  mesh.frustumCulled = false;
  const one = new Vector3(1, 1, 1);
  const part = (u: number, from: number, to: number) => MathUtils.smoothstep(u, from, to);
  const gather = (u: number) => {
    chips.forEach((c, i) => {
      const at = c.from.clone().lerp(c.front, part(u, 0, 0.4)).lerp(c.pot, part(u, 0.5, 1));
      mesh.setMatrixAt(i, new Matrix4().compose(at, c.turn, one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  gather(0);
  return { mesh, gather };
}

/** Players' stacks behind their cards, and the dealer button. */
export function buildChips(l: TableLayout, button: number): Group {
  const group = new Group();
  const at: Matrix4[][] = CHIP_KINDS.map(() => []);
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const stack = (kind: number, count: number, x: number, z: number) => {
    for (let i = 0; i < count; i++) {
      spin.setFromAxisAngle(up, Math.random() * 6.3);
      const jitter = () => (Math.random() - 0.5) * 0.14;
      at[kind].push(new Matrix4().compose(new Vector3(x + jitter(), CHIP.h * (i + 0.5), z + jitter()), spin.clone(), new Vector3(1, 1, 1)));
    }
  };
  l.seats.forEach((_, seat) =>
    CHIP_KINDS.forEach((_, k) => {
      const p = stackSpot(l, seat, k);
      stack(k, stackHeight(seat, k), p.x, p.z);
    }),
  );

  const shape = CHIP_SHAPE();
  CHIP_KINDS.forEach((_, k) => {
    const mesh = chipMesh(k, at[k].length, shape);
    at[k].forEach((m, i) => mesh.setMatrixAt(i, m));
    group.add(mesh);
  });

  const lammer = new MeshPhysicalMaterial({ map: chipFace("#f5f1e6", "#f5f1e6", "DEALER"), roughness: 0.3, clearcoat: 0.7 });
  const disc = new Mesh(new CylinderGeometry(2.9, 2.9, 0.8, 48), [new MeshPhysicalMaterial({ color: "#f5f1e6", roughness: 0.3, clearcoat: 0.7 }), lammer, lammer]);
  const s = l.seats[button];
  const o = l.out[button];
  disc.position.set(s.x - o.x * 4 - o.z * 8, 0.4, s.z - o.z * 4 + o.x * 8);
  disc.rotation.y = Math.PI / 2;
  disc.castShadow = true;
  group.add(disc);
  return group;
}
