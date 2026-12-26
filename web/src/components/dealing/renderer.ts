import { ACESFilmicToneMapping, Color, Fog, Mesh, MeshBasicMaterial, PMREMGenerator, RingGeometry, WebGLRenderer, type Scene } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function newRenderer(canvas: HTMLCanvasElement) {
  const r = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  r.toneMapping = ACESFilmicToneMapping;
  r.shadowMap.enabled = true;
  return r;
}

/** A dark room with a little light of its own, for soft reflections. */
export function darkRoom(scene: Scene, renderer: WebGLRenderer) {
  scene.background = new Color("#0a0605");
  scene.fog = new Fog("#0a0605", 230, 480);
  const room = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.16;
  room.dispose();
  pmrem.dispose();
}

/** A flat ring of light on the cloth. */
export function ring(inner: number, outer: number, color: string) {
  const m = new Mesh(new RingGeometry(inner, outer, 64), new MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  return m;
}
