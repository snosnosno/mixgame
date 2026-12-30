import { ACESFilmicToneMapping, Color, Fog, Mesh, MeshBasicMaterial, PMREMGenerator, RingGeometry, WebGLRenderer, type Scene } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/** Every pixel of a phone's screen: with fewer, the cards look blurred. */
const sharpest = () => Math.min(window.devicePixelRatio, 3);

/** `redraw`: a phone that took the 3D canvas away in the background gives it back empty. */
export function newRenderer(canvas: HTMLCanvasElement, redraw: () => void) {
  const r = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  r.setPixelRatio(sharpest());
  r.toneMapping = ACESFilmicToneMapping;
  r.shadowMap.enabled = true;
  canvas.addEventListener("webglcontextrestored", redraw);
  return r;
}

/** Browsers allow only a few 3D canvases: one that has left the page gives its place back at once. */
export function closeRenderer(r: WebGLRenderer) {
  r.dispose();
  if (!r.domElement.isConnected) r.forceContextLoss();
}

/** Around the table and the chip desk. */
export const ROOM_COLOR = "#0a0605";

/** A dark room with a little light of its own, for soft reflections. */
export function darkRoom(scene: Scene, renderer: WebGLRenderer) {
  scene.background = new Color(ROOM_COLOR);
  scene.fog = new Fog(ROOM_COLOR, 230, 480);
  const room = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.16;
  room.dispose();
  pmrem.dispose();
}

/** Pixel ratio while things move on a phone that cannot keep up. */
const MOVING = 1.25;

/** A phone that cannot keep up gets fewer pixels while things move, instead of a stuttering card; what lies still is always sharp. */
export class FrameTuner {
  private slow = 0;
  private last = 0;
  private weak = false;
  constructor(private readonly renderer: WebGLRenderer) {}
  frame(now: number) {
    const gap = now - this.last;
    if (this.last && gap < 200) this.slow = Math.max(0, this.slow + (gap > 26 ? 1 : -1));
    // From its second frame on: a single new picture is no movement.
    if (this.last && this.weak) this.ratio(MOVING);
    this.last = now;
    if (this.slow >= 24) this.weak = true;
  }
  /** Nothing moves any more: `draw` it once with every pixel. The wait until the next frame is no slowness. */
  rest(draw: () => void) {
    this.last = 0;
    if (this.ratio(sharpest())) draw();
  }
  private ratio(to: number) {
    if (Math.abs(this.renderer.getPixelRatio() - to) < 0.01 || sharpest() <= MOVING) return false;
    this.renderer.setPixelRatio(to);
    return true;
  }
}

/** A flat ring of light on the cloth. */
export function ring(inner: number, outer: number, color: string) {
  const m = new Mesh(new RingGeometry(inner, outer, 64), new MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  return m;
}

/** Steps of a ring that spreads over the cloth from `p` and fades. */
export function rippling(m: ReturnType<typeof ring>, p: { x: number; z: number }) {
  return (u: number) => {
    m.visible = u < 1;
    m.position.set(p.x, 0.1, p.z);
    m.scale.setScalar(1.5 + u * 5);
    m.material.opacity = 0.7 * (1 - u);
  };
}
