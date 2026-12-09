import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { allUpDirs, symmetryGroup, upDirFor, type DieVisual } from './dice';
import { BALL_RADIUS, isBall, isPoly, polyShape } from './shapes';

// Physics table mode. The game still decides every result first. When the
// table is thrown, the whole throw is simulated ahead of time, then played
// back. Each die is then shown through one of its shape's own symmetries,
// chosen so the decided face is the one that lands on top. Because the
// symmetry maps the shape onto itself, nothing visibly jumps.

const STEP = 1 / 60;
const MAX_FRAMES = 200; // about 3.3 seconds of simulated time at most
const MIN_FRAMES = 30;
// The rail sits just inside the felt's stitched border, so dice never come to rest on the wood.
const FELT_RADIUS = 5.95;
const UP = new THREE.Vector3(0, 1, 0);

interface Entry {
  visual: DieVisual;
  body: CANNON.Body;
  dirs: CANNON.Vec3[];
}

const tmp = new CANNON.Vec3();

/** How squarely a die sits: 1 when a face is flat on the felt, lower when tipped or on an edge. */
function flatness(e: Entry): number {
  if (e.dirs.length === 0) return 1;
  let best = -1;
  for (const d of e.dirs) {
    e.body.quaternion.vmult(d, tmp);
    if (tmp.y > best) best = tmp.y;
  }
  return best;
}

export interface Throw {
  visual: DieVisual;
  face: number;
  onLand?: () => void;
}

interface Playback {
  frames: Float32Array; // 7 numbers (position, quaternion) per body per frame
  frameCount: number;
  start: number;
  rate: number;
  pending: Throw[];
  /** Labels switch to the new symmetry a few frames in, while the dice spin fastest. */
  switchFrame: number;
  before: THREE.Quaternion[];
  after: THREE.Quaternion[];
  /** Frame and strength of each knock, for the clatter sounds. */
  impacts: [number, number][];
  played: number;
  /** Number swaps for polyhedral dice, done at the switch frame. */
  relabels: (() => void)[];
}

/**
 * Dice with thirty faces or more roll as balls: they are nearly round, and
 * many-faced shapes knocking together are slow to work out. As they come to
 * rest they rock onto their nearest face (see settleRound).
 */
const rollsAsBall = (tier: number) => isPoly(tier) && polyShape(tier).faces.length >= 30;

function shapeFor(tier: number, scale: number): CANNON.Shape {
  if (rollsAsBall(tier)) return new CANNON.Sphere(polyShape(tier).inradius * scale);
  if (isPoly(tier)) {
    const shape = polyShape(tier);
    return new CANNON.ConvexPolyhedron({
      vertices: shape.vertices.map((v) => new CANNON.Vec3(v.x * scale, v.y * scale, v.z * scale)),
      faces: shape.faces.map((f) => [...f]),
    });
  }
  if (isBall(tier)) return new CANNON.Sphere(BALL_RADIUS * scale);
  // Coins get a slightly thicker body than they look, so they cannot get wedged under a die.
  if (tier === 0) return new CANNON.Cylinder(0.5 * scale, 0.5 * scale, Math.max(0.12 * scale, 0.09), 24);
  if (tier === 1) {
    const r = 0.62 * scale;
    const v = [
      [1, 1, 1],
      [-1, -1, 1],
      [-1, 1, -1],
      [1, -1, -1],
    ].map(([x, y, z]) => new CANNON.Vec3(x, y, z).scale(r / Math.sqrt(3)));
    // Faces wound so their normals point outwards.
    const faces = [
      [0, 1, 2],
      [0, 3, 1],
      [0, 2, 3],
      [1, 3, 2],
    ].map((f) => {
      const [a, b, c] = f.map((i) => v[i]);
      const n = b.vsub(a).cross(c.vsub(a));
      const centre = a.vadd(b).vadd(c);
      return n.dot(centre) < 0 ? [f[0], f[2], f[1]] : f;
    });
    return new CANNON.ConvexPolyhedron({ vertices: v, faces });
  }
  const h = 0.4 * scale;
  return new CANNON.Box(new CANNON.Vec3(h, h, h));
}

export class TablePhysics {
  private world = new CANNON.World({ gravity: new CANNON.Vec3(0, -24, 0) });
  private entries: Entry[] = [];
  private playback: Playback | null = null;
  private diceMaterial = new CANNON.Material('dice');
  /** Milliseconds the last throw took to simulate, for the debug readout. */
  lastSimMs = 0;
  /** Simulated seconds the last throw lasted. */
  lastSeconds = 0;
  /** Called during playback when dice knock into the table or each other. */
  onImpact: (strength: number) => void = () => {};
  private impacts: [number, number][] = [];
  private simFrame = 0;

  constructor() {
    const world = this.world;
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    (world.solver as CANNON.GSSolver).iterations = 8;
    const felt = new CANNON.Material('felt');
    world.addContactMaterial(new CANNON.ContactMaterial(felt, this.diceMaterial, { friction: 0.5, restitution: 0.25 }));
    world.addContactMaterial(
      new CANNON.ContactMaterial(this.diceMaterial, this.diceMaterial, { friction: 0.25, restitution: 0.35 }),
    );

    const floor = new CANNON.Body({ mass: 0, material: felt, shape: new CANNON.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    floor.position.y = 0.01;
    world.addBody(floor);

    // An invisible rail around the felt keeps the dice on the table.
    const segments = 36;
    const len = ((2 * Math.PI * (FELT_RADIUS + 0.2)) / segments) * 1.1;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const wall = new CANNON.Body({ mass: 0, material: felt, shape: new CANNON.Box(new CANNON.Vec3(0.2, 2, len / 2)) });
      wall.position.set(Math.cos(a) * (FELT_RADIUS + 0.2), 2, Math.sin(a) * (FELT_RADIUS + 0.2));
      wall.quaternion.setFromEuler(0, -a, 0);
      world.addBody(wall);
    }

  }

  /** Replaces the dice in the world with these visuals, at their current poses. */
  setDice(visuals: DieVisual[]): void {
    this.finishPlayback();
    for (const e of this.entries) this.world.removeBody(e.body);
    this.entries = visuals.map((visual) => {
      const s = visual.scale;
      const body = new CANNON.Body({
        mass: s * s * s,
        material: this.diceMaterial,
        shape: shapeFor(visual.tier, s),
        linearDamping: 0.25,
        angularDamping: isBall(visual.tier) || rollsAsBall(visual.tier) ? 0.6 : 0.3,
        sleepSpeedLimit: 0.3,
        sleepTimeLimit: 0.2,
      });
      // The mesh shows body * correction, so the body is mesh * inverse(correction).
      const q = visual.mesh.quaternion.clone().multiply(visual.correction.clone().invert());
      body.position.set(visual.mesh.position.x, visual.mesh.position.y, visual.mesh.position.z);
      body.quaternion.set(q.x, q.y, q.z, q.w);
      body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
        const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (v > 1.2) this.impacts.push([this.simFrame, v]);
      });
      this.world.addBody(body);
      visual.physical = true;
      const dirs = allUpDirs(visual.tier).map((d) => new CANNON.Vec3(d.x, d.y, d.z));
      return { visual, body, dirs };
    });
  }

  /** Throws the given dice, simulates until everything settles, and starts the playback. */
  throwDice(throws: Throw[], now: number, maxSeconds: number, from?: { x: number; z: number }): void {
    this.finishPlayback();
    const t0 = performance.now();
    const thrown = new Set(throws.map((t) => t.visual));
    for (const e of this.entries) {
      if (!thrown.has(e.visual)) continue;
      const b = e.body;
      const p = b.position;
      // Up and loosely towards the middle, with a sideways push and spin.
      // When a helper throws, the dice fly away from where they stand.
      const a = from ? Math.atan2(-from.z, -from.x) + (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
      const push = from ? 2 + Math.random() * 3 : 1.5 + Math.random() * 3;
      b.velocity.set(Math.cos(a) * push - p.x * 0.2, 4 + Math.random() * 2, Math.sin(a) * push - p.z * 0.2);
      const spin = 10 + Math.random() * 10;
      b.angularVelocity.set((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
      b.position.y += 0.05;
      b.wakeUp();
    }

    const n = this.entries.length;
    const frames = new Float32Array(MAX_FRAMES * n * 7);
    let frameCount = 0;
    let calm = 0;
    const nudges = new Map(this.entries.map((e) => [e, 0]));
    this.impacts = [];
    for (; frameCount < MAX_FRAMES; frameCount++) {
      this.simFrame = frameCount;
      this.world.step(STEP);
      const base = frameCount * n * 7;
      let moving = false;
      // After a second and a half, small jiggles (a coin rocking under a die) no longer count.
      const loose = Math.max(0, frameCount * STEP - 1.5);
      const vMax = 0.15 + 0.5 * loose;
      const wMax = 0.4 + 1.5 * loose;
      this.entries.forEach((e, i) => {
        const b = e.body;
        const limit = flatness(e) > 0.95 ? 1 : 0; // only a die sitting flat may ignore small jiggles
        frames.set([b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], base + i * 7);
        if (b.sleepState !== CANNON.Body.SLEEPING && (b.velocity.length() > 0.15 + (vMax - 0.15) * limit || b.angularVelocity.length() > 0.4 + (wMax - 0.4) * limit)) moving = true;
      });
      // A coin or die that comes to rest on its edge gets a gentle nudge to tip over.
      // A small hop towards the middle also frees one leaning on the rail.
      if (frameCount > 20) {
        for (const e of this.entries) {
          const b = e.body;
          if (nudges.get(e)! < 4 && b.velocity.length() < 0.4 && b.angularVelocity.length() < 1.5 && flatness(e) < 0.6) {
            nudges.set(e, nudges.get(e)! + 1);
            b.wakeUp();
            const r = Math.max(0.5, Math.hypot(b.position.x, b.position.z));
            b.velocity.set((-b.position.x / r) * 1.2, 1.5, (-b.position.z / r) * 1.2);
            b.angularVelocity.set(Math.random() * 8 - 4, 0, Math.random() * 8 - 4);
            moving = true;
          }
        }
      }
      calm = moving ? 0 : calm + 1;
      if (calm >= 8 && frameCount >= MIN_FRAMES) {
        frameCount++;
        break;
      }
    }
    // Stop anything still drifting, so the end of the playback matches the world.
    for (const e of this.entries) {
      e.body.velocity.setZero();
      e.body.angularVelocity.setZero();
    }

    this.settleRound(frames, frameCount);

    // Pick, for each thrown die, the symmetry that puts the decided face on top.
    const before = this.entries.map((e) => e.visual.correction.clone());
    const relabels: (() => void)[] = [];
    for (const t of throws) {
      const e = this.entries.find((x) => x.visual === t.visual);
      if (!e) continue;
      const bq = new THREE.Quaternion(e.body.quaternion.x, e.body.quaternion.y, e.body.quaternion.z, e.body.quaternion.w);
      if (t.visual.relabels) {
        relabels.push(() => t.visual.relabelForLanding(bq, t.face));
        continue;
      }
      let landed = UP;
      let best = -Infinity;
      for (const d of allUpDirs(t.visual.tier)) {
        const dot = d.clone().applyQuaternion(bq).dot(UP);
        if (dot > best) {
          best = dot;
          landed = d;
        }
      }
      const want = upDirFor(t.visual.tier, t.face);
      let pick = new THREE.Quaternion();
      best = -Infinity;
      for (const g of symmetryGroup(t.visual.tier)) {
        const dot = want.clone().applyQuaternion(g).dot(landed);
        if (dot > best) {
          best = dot;
          pick = g;
        }
      }
      t.visual.correction.copy(pick);
    }
    const after = this.entries.map((e) => e.visual.correction.clone());

    const seconds = frameCount * STEP;
    this.playback = {
      frames,
      frameCount,
      start: now,
      // The last quarter of a throw is barely visible settling, so a quick
      // next roll may cut it short.
      rate: Math.max(1, (seconds * 0.75) / Math.max(0.1, maxSeconds)),
      pending: throws,
      switchFrame: Math.min(6, frameCount - 1),
      before,
      after,
      impacts: this.impacts,
      played: 0,
      relabels,
    };
    this.lastSimMs = performance.now() - t0;
    this.lastSeconds = seconds;
  }

  /**
   * Many-faced dice rolled as balls, so they stop at any angle. Over the last
   * frames of the throw each one rocks onto the face nearest the felt.
   */
  private settleRound(frames: Float32Array, frameCount: number): void {
    const n = this.entries.length;
    const span = Math.min(16, frameCount - 1);
    const q = new THREE.Quaternion();
    const part = new THREE.Quaternion();
    this.entries.forEach((e, i) => {
      if (!rollsAsBall(e.visual.tier)) return;
      const end = new THREE.Quaternion(e.body.quaternion.x, e.body.quaternion.y, e.body.quaternion.z, e.body.quaternion.w);
      let top = UP;
      let best = -Infinity;
      for (const normal of polyShape(e.visual.tier).normals) {
        const world = normal.clone().applyQuaternion(end);
        if (world.y > best) {
          best = world.y;
          top = world;
        }
      }
      const fix = new THREE.Quaternion().setFromUnitVectors(top, UP);
      for (let f = frameCount - 1 - span; f < frameCount; f++) {
        const k = span > 0 ? (f - (frameCount - 1 - span)) / span : 1;
        const a = (f * n + i) * 7;
        q.set(frames[a + 3], frames[a + 4], frames[a + 5], frames[a + 6]);
        part.identity().slerp(fix, k * k * (3 - 2 * k)).multiply(q);
        frames.set([part.x, part.y, part.z, part.w], a + 3);
      }
      const rest = fix.multiply(end);
      e.body.quaternion.set(rest.x, rest.y, rest.z, rest.w);
    });
  }

  private apply(frame: number, next: number, f: number): void {
    const pb = this.playback!;
    const n = this.entries.length;
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion();
    this.entries.forEach((e, i) => {
      const a = (frame * n + i) * 7;
      const b = (next * n + i) * 7;
      const fr = pb.frames;
      const m = e.visual.mesh;
      m.position.set(fr[a] + (fr[b] - fr[a]) * f, fr[a + 1] + (fr[b + 1] - fr[a + 1]) * f, fr[a + 2] + (fr[b + 2] - fr[a + 2]) * f);
      q0.set(fr[a + 3], fr[a + 4], fr[a + 5], fr[a + 6]);
      q1.set(fr[b + 3], fr[b + 4], fr[b + 5], fr[b + 6]);
      m.quaternion.copy(q0.slerp(q1, f)).multiply(frame < pb.switchFrame ? pb.before[i] : pb.after[i]);
    });
    if (frame >= pb.switchFrame && pb.relabels.length) {
      for (const r of pb.relabels) r();
      pb.relabels = [];
    }
  }

  /** Jumps any running throw to its end, so the meshes rest where the world is. */
  finishPlayback(): void {
    const pb = this.playback;
    if (!pb) return;
    this.playback = null;
    const last = pb.frameCount - 1;
    this.playback = pb;
    this.apply(last, last, 0);
    this.playback = null;
    for (const t of pb.pending) t.onLand?.();
  }

  /** Moves the meshes along the recorded throw. */
  update(now: number): void {
    const pb = this.playback;
    if (!pb) return;
    const pos = ((now - pb.start) * pb.rate) / STEP;
    if (pos >= pb.frameCount - 1) {
      this.finishPlayback();
      return;
    }
    const frame = Math.floor(pos);
    this.apply(frame, frame + 1, pos - frame);
    // Clatter: at most a few knocks per screen frame, loudest first.
    const due = pb.impacts.filter(([f]) => f <= frame && f >= pb.played);
    pb.played = frame + 1;
    due.sort((a, b) => b[1] - a[1]);
    for (const [, v] of due.slice(0, 3)) this.onImpact(v);
  }

  /** Lets newly placed dice drop and come to rest. */
  settle(now: number): void {
    this.throwDice([], now, 1.2);
  }

  /** Lets go of the visuals so the scripted tumble can drive them again. */
  clear(): void {
    this.finishPlayback();
    for (const e of this.entries) {
      this.world.removeBody(e.body);
      e.visual.physical = false;
    }
    this.entries = [];
  }
}
