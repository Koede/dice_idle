import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DieVisual, setCoinHeadsLabels } from '../../render/dice';
import { TokenCoin } from '../../render/tokencoin';
import { buildRoom, type Room } from '../../render/room';
import { PostFx } from '../../render/post';
import { THEMES } from '../../core/bags';
import { COINS, ladderTier, type Item } from '../data';
import type { Marks, Seam } from '../row';

// The run's table: a felt row of slots with a coin rest in front of each gap.
// Dice slide into slots from the hand, tumble when thrown, then glowing bridges show which ones linked.

const BAG_SPOT = new THREE.Vector3(-5.6, 0, -3.4);
const HAND_SPOT = new THREE.Vector3(0, 0, 4.2);
const DISCARD_SPOT = new THREE.Vector3(5.6, 0, -3.6);
const ROW_Z = 0.2;
const REST_Z = 1.25;

interface Piece {
  uid: number;
  group: THREE.Group;
  die: DieVisual | null;
  token: TokenCoin | null;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t0: number;
  t1: number;
  arc: number;
  leaving: boolean;
  bump: number;
}

export class RunScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private room: Room;
  private post: PostFx;
  private pieces: Piece[] = [];
  private felt = new THREE.Group();
  private bridges: THREE.Mesh[] = [];
  private ray = new THREE.Raycaster();
  private camBase = new THREE.Vector3();
  private look = new THREE.Vector3(0, 0, 0.8);
  private shake = { start: -10, length: 0, strength: 0 };
  private slots = 5;
  private dropMark: THREE.Mesh;
  narrow = false;

  constructor(private canvas: HTMLCanvasElement) {
    setCoinHeadsLabels(COINS.map((c) => `+${c.chips}`));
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
    this.scene.add(this.felt);
    this.dropMark = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.64, 40),
      new THREE.MeshBasicMaterial({ color: '#9be86a', transparent: true, opacity: 0.95, depthTest: false }),
    );
    this.dropMark.rotation.x = -Math.PI / 2;
    this.dropMark.renderOrder = 5;
    this.dropMark.visible = false;
    this.scene.add(this.dropMark);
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
    this.narrow = this.camera.aspect < 0.95;
    this.look.set(0, 0, this.narrow ? 1.2 : 0.8);
    // Fit the whole row: pull back on a narrow screen.
    const width = this.spacing() * (this.slots - 1) + (this.narrow ? 1.3 : 2.2);
    const fitDist = width / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / this.camera.aspect;
    const dist = Math.max(9.5, fitDist * 1.05);
    const tilt = this.narrow ? 0.62 : 0.72;
    this.camBase.set(0, dist * Math.sin(tilt) + 1.5, dist * Math.cos(tilt) + 0.8);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.look);
    this.camera.updateProjectionMatrix();
  }

  private spacing(): number {
    if (this.narrow) return this.slots > 5 ? 1.2 : 1.32;
    return this.slots > 5 ? 1.32 : 1.5;
  }

  slotPos(i: number): THREE.Vector3 {
    return new THREE.Vector3((i - (this.slots - 1) / 2) * this.spacing(), 0, ROW_Z);
  }

  gapPos(g: number, k = 0): THREE.Vector3 {
    const x = (g + 0.5 - (this.slots - 1) / 2) * this.spacing();
    return new THREE.Vector3(x, k * 0.16, REST_Z);
  }

  /** Lays out the felt for a table: slots, coin rests, the Gold slot, Lantern and Thorn gaps, and a hole. */
  setFelt(slots: number, marks: Marks, hole: number): void {
    this.slots = slots;
    this.resize();
    for (const c of [...this.felt.children]) {
      this.felt.remove(c);
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material)?.dispose?.();
    }
    this.bridges = [];
    for (let i = 0; i < slots; i++) {
      const p = this.slotPos(i);
      const isHole = i === hole;
      const gold = marks.gold === i;
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.62, 40),
        new THREE.MeshStandardMaterial({
          color: isHole ? '#050302' : gold ? '#c99a2e' : '#2f5a3a',
          emissive: gold ? new THREE.Color('#6a4a08') : new THREE.Color('#000000'),
          roughness: 0.9,
        }),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(p.x, 0.012, p.z);
      disc.receiveShadow = true;
      this.felt.add(disc);
      const rim = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.7, 40),
        new THREE.MeshStandardMaterial({ color: isHole ? '#3a1a10' : gold ? '#ffd56a' : '#c9a46a', roughness: 0.5, metalness: 0.4 }),
      );
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(p.x, 0.014, p.z);
      this.felt.add(rim);
    }
    for (let g = 0; g < slots - 1; g++) {
      const p = this.gapPos(g);
      const lantern = marks.lantern === g;
      const thorn = marks.thorn === g;
      const rest = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.37, 0.03, 32),
        new THREE.MeshStandardMaterial({ color: lantern ? '#ffd56a' : thorn ? '#7a2a22' : '#5a4628', metalness: 0.6, roughness: 0.45, emissive: lantern ? new THREE.Color('#a8781a') : new THREE.Color('#000') }),
      );
      rest.position.set(p.x, 0.02, p.z);
      rest.receiveShadow = true;
      this.felt.add(rest);
      if (lantern || thorn) {
        const mark = lantern
          ? new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshStandardMaterial({ color: '#fff1b0', emissive: new THREE.Color('#ffc24a'), emissiveIntensity: 2 }))
          : new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 8), new THREE.MeshStandardMaterial({ color: '#b8342a', roughness: 0.6 }));
        const sp = this.slotPos(g).add(this.slotPos(g + 1)).multiplyScalar(0.5);
        mark.position.set(sp.x, lantern ? 0.18 : 0.18, sp.z - 0.55);
        this.felt.add(mark);
      }
      // The bridge that lights up when this gap links.
      const a = this.slotPos(g);
      const b = this.slotPos(g + 1);
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(b.x - a.x, 0.06, 0.16),
        new THREE.MeshStandardMaterial({ color: '#ffe08a', emissive: new THREE.Color('#ffb02a'), emissiveIntensity: 1.6, transparent: true, opacity: 0 }),
      );
      bridge.position.set((a.x + b.x) / 2, 0.05, ROW_Z - 0.62);
      this.felt.add(bridge);
      this.bridges.push(bridge);
    }
  }

  private makePiece(it: Item): Piece {
    const group = new THREE.Group();
    let die: DieVisual | null = null;
    let token: TokenCoin | null = null;
    if (it.kind === 'coin' && it.token) {
      token = new TokenCoin(new THREE.Vector3(0, 0, 0));
      token.mesh.scale.setScalar(0.7);
      group.add(token.mesh);
    } else if (it.kind === 'coin') {
      die = new DieVisual(0, it.size, new THREE.Vector3(0, 0, 0), 0.62);
      group.add(die.mesh);
    } else {
      const tier = ladderTier(it.size);
      const theme = it.theme ? THEMES.find((t) => t.id === it.theme) : undefined;
      die = new DieVisual(tier, 0, new THREE.Vector3(0, 0, 0), undefined, theme ? { id: `run-${theme.id}`, ...theme.look, chase: false } : undefined);
      group.add(die.mesh);
    }
    group.userData.uid = it.uid;
    this.scene.add(group);
    const p: Piece = { uid: it.uid, group, die, token, from: new THREE.Vector3(), to: new THREE.Vector3(), t0: 0, t1: 0, arc: 0, leaving: false, bump: -10 };
    return p;
  }

  private disposePiece(p: Piece): void {
    this.scene.remove(p.group);
    p.die?.dispose();
    p.token?.dispose();
  }

  private moveTo(p: Piece, to: THREE.Vector3, now: number, length: number, arc = 0.6): void {
    p.from = p.group.position.clone();
    p.to = to.clone();
    p.t0 = now;
    p.t1 = now + length;
    p.arc = arc;
  }

  /** Clears the table at once. */
  clear(): void {
    for (const p of this.pieces) this.disposePiece(p);
    this.pieces = [];
    this.showLinks(null);
  }

  /**
   * Makes the row match the run: new pieces hop in from the hand, pieces taken back hop out to the hand.
   * `faces` sets the face a die shows while it waits (its top face by default).
   */
  syncRow(row: (Item | null)[], gaps: Item[][], instant = false): void {
    const now = this.clock.getElapsedTime();
    const want = new Map<number, THREE.Vector3>();
    const items = new Map<number, Item>();
    row.forEach((d, i) => {
      if (d) {
        want.set(d.uid, this.slotPos(i));
        items.set(d.uid, d);
      }
    });
    gaps.forEach((g, gi) =>
      g.forEach((c, k) => {
        want.set(c.uid, this.gapPos(gi, k));
        items.set(c.uid, c);
      }),
    );
    for (const p of this.pieces) {
      if (p.leaving || want.has(p.uid)) continue;
      p.leaving = true;
      this.moveTo(p, HAND_SPOT, now, instant ? 0.01 : 0.3, 0.8);
    }
    for (const [uid, spot] of want) {
      let p = this.pieces.find((x) => x.uid === uid && !x.leaving);
      if (!p) {
        const it = items.get(uid)!;
        p = this.makePiece(it);
        this.pieces.push(p);
        p.group.position.copy(instant ? spot : HAND_SPOT);
        this.idleFace(p, it, now);
        this.moveTo(p, spot, now, instant ? 0.01 : 0.32, 0.9);
      } else if (!p.to.equals(spot)) this.moveTo(p, spot, now, 0.25, 0.4);
    }
  }

  private idleFace(p: Piece, it: Item, now: number): void {
    if (p.token) p.token.flip(true, now, 0.01);
    else if (it.kind === 'coin') p.die!.roll(1, now, 0.01);
    else {
      const top = it.size >= 6 ? 100 : [4, 6, 8, 12, 20, 30][it.size];
      p.die!.roll(top - (it.shaved ?? 0), now, 0.01);
    }
  }

  /** Tumbles every die to its face and flips every coin, left to right. Returns the time it takes, in seconds. */
  throwAll(row: (number | null)[], faces: (number | null)[], gaps: number[][], coins: boolean[][]): number {
    const now = this.clock.getElapsedTime();
    let end = 0;
    row.forEach((uid, i) => {
      if (uid === null) return;
      const p = this.pieces.find((x) => x.uid === uid && !x.leaving);
      if (!p?.die) return;
      const delay = i * 0.09;
      const len = 0.85 + Math.random() * 0.25;
      p.die.roll(faces[i]!, now, delay + len, undefined, 1.3);
      end = Math.max(end, delay + len);
    });
    gaps.forEach((g, gi) =>
      g.forEach((uid, k) => {
        const p = this.pieces.find((x) => x.uid === uid && !x.leaving);
        if (!p) return;
        const len = 0.7 + gi * 0.08 + k * 0.05;
        if (p.token) p.token.flip(coins[gi][k], now, len);
        else p.die?.roll(coins[gi][k] ? 1 : 0, now, len, undefined, 1.6);
        end = Math.max(end, len);
      }),
    );
    return end;
  }

  /** Lights the bridges for linked gaps (null hides them). */
  showLinks(seams: Seam[] | null, upTo = Infinity): void {
    this.bridges.forEach((b, g) => {
      const s = seams?.[g];
      const on = !!s && s.linked && g < upTo;
      (b.material as THREE.MeshStandardMaterial).opacity = on ? 0.95 : 0;
    });
  }

  /** A little hop for the piece in a slot or on a gap. */
  bump(uid: number): void {
    const p = this.pieces.find((x) => x.uid === uid && !x.leaving);
    if (p) p.bump = this.clock.getElapsedTime();
  }

  /** Sends every piece on the table to the discard. */
  sweep(): number {
    const now = this.clock.getElapsedTime();
    this.pieces.forEach((p, k) => {
      if (p.leaving) return;
      p.leaving = true;
      this.moveTo(p, DISCARD_SPOT, now + k * 0.04, 0.5, 1.4);
    });
    return 0.6;
  }

  shakeCamera(strength = 0.15, length = 0.3): void {
    this.shake = { start: this.clock.getElapsedTime(), length, strength };
  }

  /** The uid of the piece under a canvas point, or -1. */
  pick(x: number, y: number): number {
    const v = new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, -(y / this.canvas.clientHeight) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const live = this.pieces.filter((p) => !p.leaving);
    const hits = this.ray.intersectObjects(live.map((p) => p.group), true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.uid === undefined) o = o.parent;
      if (o) return o.userData.uid as number;
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const at = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(plane, at)) return -1;
    let best = -1;
    let dist = 0.7;
    for (const p of live) {
      const d = p.to.clone().setY(0).distanceTo(at);
      if (d < dist) {
        dist = d;
        best = p.uid;
      }
    }
    return best;
  }

  /** The slot index under a canvas point, or -1. */
  pickSlot(x: number, y: number): number {
    const v = new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, -(y / this.canvas.clientHeight) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const at = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at)) return -1;
    for (let i = 0; i < this.slots; i++) if (this.slotPos(i).distanceTo(at) < 0.75) return i;
    return -1;
  }

  /** The gap index under a canvas point (on the felt in front of the row, between two dice), or -1. */
  pickGap(x: number, y: number): number {
    const v = new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, -(y / this.canvas.clientHeight) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const at = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at)) return -1;
    if (at.z < ROW_Z - 0.5 || at.z > REST_Z + 1) return -1;
    let best = -1;
    let dist = this.spacing() * 0.55;
    for (let g = 0; g < this.slots - 1; g++) {
      const d = Math.abs(this.gapPos(g).x - at.x);
      if (d < dist) {
        dist = d;
        best = g;
      }
    }
    return best;
  }

  /** Shows a ring on a slot or a gap rest while something is dragged over it (null hides it). */
  setDrop(target: { kind: 'slot' | 'gap'; index: number; ok: boolean } | null): void {
    if (!target) {
      this.dropMark.visible = false;
      return;
    }
    const p = target.kind === 'slot' ? this.slotPos(target.index) : this.gapPos(target.index);
    this.dropMark.position.set(p.x, 0.06, p.z);
    this.dropMark.scale.setScalar(target.kind === 'slot' ? 1.05 : 0.62);
    (this.dropMark.material as THREE.MeshBasicMaterial).color.set(target.ok ? '#9be86a' : '#e8604a');
    this.dropMark.visible = true;
  }

  /** Hides or shows the piece with this uid (while a copy of it is being dragged). */
  setHeld(uid: number, held: boolean): void {
    const p = this.pieces.find((x) => x.uid === uid && !x.leaving);
    if (p) p.group.visible = !held;
  }

  private project(p: THREE.Vector3): { x: number; y: number } {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-v.y * 0.5 + 0.5) * this.canvas.clientHeight };
  }

  /** Screen point above a slot (canvas pixels). */
  slotScreen(i: number, lift = 1.2): { x: number; y: number } {
    return this.project(this.slotPos(i).setY(lift));
  }

  /** Screen point for a gap's label: on the felt between the two dice, just behind the coin rest. */
  gapScreen(g: number): { x: number; y: number } {
    const p = this.gapPos(g);
    return this.project(new THREE.Vector3(p.x, 0.05, REST_Z + 0.55));
  }

  /** Screen point just in front of a gap's coin rest. */
  restScreen(g: number): { x: number; y: number } {
    return this.project(this.gapPos(g).setZ(REST_Z + 0.55));
  }

  render(): void {
    const now = this.clock.getElapsedTime();
    const gone: Piece[] = [];
    for (const p of this.pieces) {
      const t = p.t1 > p.t0 ? Math.min(1, Math.max(0, (now - p.t0) / (p.t1 - p.t0))) : 1;
      const e = 1 - (1 - t) ** 3;
      p.group.position.x = p.from.x + (p.to.x - p.from.x) * e;
      p.group.position.z = p.from.z + (p.to.z - p.from.z) * e;
      const tb = now - p.bump;
      const hop = tb >= 0 && tb < 0.3 ? Math.sin((tb / 0.3) * Math.PI) * 0.4 : 0;
      p.group.position.y = p.from.y + (p.to.y - p.from.y) * e + Math.sin(t * Math.PI) * p.arc + hop;
      if (p.leaving) p.group.scale.setScalar(Math.max(0.01, 1 - t * 0.75));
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

export { BAG_SPOT };
