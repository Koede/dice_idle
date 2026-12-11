import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DieVisual, setCoinHeadsLabels } from '../../render/dice';
import { TokenCoin } from '../../render/tokencoin';
import { buildRoom, type Room } from '../../render/room';
import { PostFx } from '../../render/post';
import { THEMES } from '../../core/bags';
import { COINS, ladderTier } from '../data';
import type { TableDie } from '../run';

// The run's table: the dice you drew sit in a row (two rows on a phone), tumble in from the bag,
// lift when picked, hop when they score and fly off when they are used.

const UP_LIFT = 0.55;
/** Where new dice come from and used dice go: the bag at the back left, the discard at the back right. */
const BAG_SPOT = new THREE.Vector3(-5.2, 0, -3.6);
const DISCARD_SPOT = new THREE.Vector3(5.4, 0, -3.8);

interface Piece {
  uid: number;
  group: THREE.Group;
  die: DieVisual | null;
  token: TokenCoin | null;
  /** Slide from `from` to `to` between t0 and t1. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  t0: number;
  t1: number;
  lift: number;
  bump: number;
  leaving: boolean;
  ring: THREE.Mesh;
}

export class RunScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private room: Room;
  private post: PostFx;
  private pieces: Piece[] = [];
  private selected = new Set<number>();
  private ray = new THREE.Raycaster();
  private camBase = new THREE.Vector3();
  private shake = { start: -10, length: 0, strength: 0 };
  private ringGeo = new THREE.RingGeometry(0.5, 0.64, 40);
  private ringMat = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: new THREE.Color('#ffb84a'), emissiveIntensity: 0.8, transparent: true, opacity: 0.85 });
  narrow = false;

  constructor(private canvas: HTMLCanvasElement) {
    setCoinHeadsLabels(COINS.map((c) => `+${c.mult}`));
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color('#1e130d');
    this.scene.fog = new THREE.Fog('#1e130d', 24, 48);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    this.scene.add(new THREE.HemisphereLight('#ffe9c9', '#3a2418', 0.6));
    const lamp = new THREE.SpotLight('#ffd9a0', 120, 32, Math.PI / 4, 0.9, 1.6);
    lamp.position.set(-2, 10, 3);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.radius = 5;
    lamp.shadow.bias = -0.0004;
    this.scene.add(lamp, lamp.target);
    const fill = new THREE.PointLight('#ff9a5a', 10, 22);
    fill.position.set(6, 3, -3);
    this.scene.add(fill);
    this.room = buildRoom(this.scene);
    this.post = new PostFx(this.renderer, this.scene, this.camera);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  resize(): void {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h);
    this.camera.aspect = w / h;
    const wasNarrow = this.narrow;
    this.narrow = this.camera.aspect < 0.95;
    // A phone sees two rows from a little higher up; a wide screen sees one long row.
    const pull = this.narrow ? Math.max(1, 0.95 / this.camera.aspect) : Math.max(1, 1.45 / this.camera.aspect);
    if (this.narrow) this.camBase.set(0, 9.2 * pull * 0.82, 6.4 * pull * 0.82);
    else this.camBase.set(0, 8.6 * pull, 7.6 * pull);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(0, 0, 0.55);
    this.camera.updateProjectionMatrix();
    if (wasNarrow !== this.narrow) this.relayout();
  }

  /** Table spot for die `i` of `n`. */
  slot(i: number, n: number): THREE.Vector3 {
    if (this.narrow && n > 4) {
      const cols = Math.ceil(n / 2);
      const row = i < cols ? 0 : 1;
      const inRow = row === 0 ? cols : n - cols;
      const k = row === 0 ? i : i - cols;
      return new THREE.Vector3((k - (inRow - 1) / 2) * 1.55, 0, row === 0 ? -0.15 : 1.55);
    }
    const gap = n > 7 ? 1.3 : 1.45;
    return new THREE.Vector3((i - (n - 1) / 2) * gap, 0, 0.6);
  }

  private relayout(): void {
    const live = this.pieces.filter((p) => !p.leaving);
    const now = this.clock.getElapsedTime();
    live.forEach((p, i) => this.moveTo(p, this.slot(i, live.length), now, 0.25));
  }

  private moveTo(p: Piece, to: THREE.Vector3, now: number, length: number): void {
    p.from = p.group.position.clone().setY(0);
    p.to = to.clone();
    p.t0 = now;
    p.t1 = now + length;
  }

  private makePiece(d: TableDie): Piece {
    const group = new THREE.Group();
    let die: DieVisual | null = null;
    let token: TokenCoin | null = null;
    if (d.item.kind === 'coin' && d.item.token) {
      token = new TokenCoin(new THREE.Vector3(0, 0, 0));
      token.mesh.scale.setScalar(0.85);
      group.add(token.mesh);
    } else if (d.item.kind === 'coin') {
      die = new DieVisual(0, d.item.size, new THREE.Vector3(0, 0, 0));
      group.add(die.mesh);
    } else {
      const tier = ladderTier(d.item.size);
      const theme = d.item.theme ? THEMES.find((t) => t.id === d.item.theme) : undefined;
      die = new DieVisual(tier, 0, new THREE.Vector3(0, 0, 0), undefined, theme ? { id: `run-${theme.id}`, ...theme.look, chase: false } : undefined);
      group.add(die.mesh);
    }
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.visible = false;
    group.add(ring);
    group.userData.uid = d.item.uid;
    this.scene.add(group);
    return { uid: d.item.uid, group, die, token, from: new THREE.Vector3(), to: new THREE.Vector3(), t0: 0, t1: 0, lift: 0, bump: -10, leaving: false, ring };
  }

  private disposePiece(p: Piece): void {
    this.scene.remove(p.group);
    p.die?.dispose();
    p.token?.dispose();
  }

  /** Clears the table at once (new round, loading a save). */
  clear(): void {
    for (const p of this.pieces) this.disposePiece(p);
    this.pieces = [];
    this.selected.clear();
  }

  /**
   * Makes the table match `table`. Dice no longer there fly to the discard; new dice tumble in from the bag
   * and land on their face; the rest slide over. Returns how long the animation takes, in seconds.
   */
  sync(table: TableDie[], opts: { instant?: boolean } = {}): number {
    const now = this.clock.getElapsedTime();
    const keep = new Set(table.map((d) => d.item.uid));
    for (const p of this.pieces) {
      if (p.leaving || keep.has(p.uid)) continue;
      p.leaving = true;
      p.ring.visible = false;
      this.moveTo(p, DISCARD_SPOT, now, 0.45);
    }
    this.selected.clear();
    const live: Piece[] = [];
    let longest = 0.45;
    table.forEach((d, i) => {
      let p = this.pieces.find((x) => x.uid === d.item.uid && !x.leaving);
      const spot = this.slot(i, table.length);
      if (!p) {
        p = this.makePiece(d);
        this.pieces.push(p);
        const delay = opts.instant ? 0 : 0.07 * live.length;
        if (opts.instant) {
          p.group.position.copy(spot);
          p.from = spot.clone();
          p.to = spot.clone();
          if (p.die) p.die.roll(d.face, now, 0.01);
          else p.token!.flip(d.face === 1, now, 0.01);
        } else {
          p.group.position.copy(BAG_SPOT);
          p.from = BAG_SPOT.clone();
          p.to = spot.clone();
          p.t0 = now + delay;
          p.t1 = now + delay + 0.6;
          const length = 0.75 + Math.random() * 0.2;
          if (p.die) p.die.roll(d.face, now, delay + length);
          else p.token!.flip(d.face === 1, now, delay + length);
          longest = Math.max(longest, delay + length);
        }
      } else {
        this.moveTo(p, spot, now, 0.3);
      }
      p.lift = 0;
      live.push(p);
    });
    // Keep leaving pieces until they are gone.
    this.pieces = [...this.pieces.filter((p) => p.leaving), ...live];
    return opts.instant ? 0 : longest;
  }

  setSelected(indexes: Iterable<number>): void {
    this.selected = new Set(indexes);
    const live = this.pieces.filter((p) => !p.leaving);
    live.forEach((p, i) => (p.ring.visible = this.selected.has(i)));
  }

  /** A little hop for a die while it scores. */
  bump(index: number): void {
    const p = this.pieces.filter((x) => !x.leaving)[index];
    if (p) p.bump = this.clock.getElapsedTime();
  }

  shakeCamera(strength = 0.15, length = 0.3): void {
    this.shake = { start: this.clock.getElapsedTime(), length, strength };
  }

  /** The table index of the die under a canvas point, or -1. */
  pick(x: number, y: number): number {
    const v = new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, -(y / this.canvas.clientHeight) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const live = this.pieces.filter((p) => !p.leaving);
    const hits = this.ray.intersectObjects(live.map((p) => p.group), true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.uid === undefined) o = o.parent;
      if (o) return live.findIndex((p) => p.group === o);
    }
    // Generous: the nearest die within a little distance on the table plane counts too.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const at = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(plane, at)) return -1;
    let best = -1;
    let dist = 0.8;
    live.forEach((p, i) => {
      const d = p.to.distanceTo(at.clone().setY(0));
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  }

  /** Screen position above die `index` (canvas pixels). */
  screenOf(index: number): { x: number; y: number } | null {
    const p = this.pieces.filter((x) => !x.leaving)[index];
    if (!p) return null;
    const pos = p.to.clone().setY(1.1 + p.lift);
    const v = pos.project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-v.y * 0.5 + 0.5) * this.canvas.clientHeight };
  }

  render(): void {
    const now = this.clock.getElapsedTime();
    const gone: Piece[] = [];
    const live = this.pieces.filter((p) => !p.leaving);
    for (const p of this.pieces) {
      const t = p.t1 > p.t0 ? Math.min(1, Math.max(0, (now - p.t0) / (p.t1 - p.t0))) : 1;
      const e = 1 - (1 - t) ** 3;
      p.group.position.x = p.from.x + (p.to.x - p.from.x) * e;
      p.group.position.z = p.from.z + (p.to.z - p.from.z) * e;
      const i = live.indexOf(p);
      const want = !p.leaving && this.selected.has(i) ? UP_LIFT : 0;
      p.lift += (want - p.lift) * 0.25;
      const tb = now - p.bump;
      const hop = tb >= 0 && tb < 0.3 ? Math.sin((tb / 0.3) * Math.PI) * 0.45 : 0;
      p.group.position.y = p.lift + hop + (p.leaving ? Math.sin(t * Math.PI) * 1.2 : 0);
      if (p.leaving) p.group.scale.setScalar(Math.max(0.01, 1 - t * 0.7));
      p.die?.update(now);
      p.token?.update(now);
      if (p.leaving && t >= 1) gone.push(p);
    }
    for (const p of gone) this.disposePiece(p);
    if (gone.length) this.pieces = this.pieces.filter((p) => !gone.includes(p));
    const ts = now - this.shake.start;
    if (ts >= 0 && ts < this.shake.length) {
      const k = this.shake.strength * (1 - ts / this.shake.length);
      this.camera.position.set(this.camBase.x + (Math.random() - 0.5) * k, this.camBase.y + (Math.random() - 0.5) * k, this.camBase.z);
    } else this.camera.position.copy(this.camBase);
    this.room.update(now);
    this.post.render();
  }

  setFancy(on: boolean): void {
    this.post.enabled = on;
  }
}
