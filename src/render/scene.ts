import * as THREE from 'three';
import { BAL, DICE, HELPERS, THEMED_COINS, gradeName, gradesFor } from '../core/data';
import type { DieResult, Game, RollEvent } from '../core/game';
import { formatNumber } from '../core/format';
import { THEMES } from '../core/bags';
import { DIE_SCALE, DieVisual, StressDie } from './dice';
import { TokenCoin } from './tokencoin';
import { portrait } from './portraits';
import { TablePhysics, type Throw } from './physics';
import { buildRoom, type Room } from './room';
import { PostFx } from './post';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Helpers are drawn this big, standing on the shop floor with the table at their waist. */
// Helpers are drawn from the waist up and stand just behind the rim, so the table hides their legs.
/** How far from the middle of the table the mystery dice sit. */
const MYSTERY_RING = 5.0;
/** At most this many mystery dice sit on the table (the best ones); the rest still roll and pay, off to the side. */
const MYSTERY_VISIBLE = 30;
const HELPER_W = 2.32;
const HELPER_H = 2.9;
const HELPER_Y = -0.2 + HELPER_H / 2;
const helperPlane = new THREE.PlaneGeometry(HELPER_W, HELPER_H);
/** Where the camera sits and looks. */
const CAM = { y: 7.9, z: 9.6, look: new THREE.Vector3(0, 0.2, -0.3) };

/** Old Marrow pulls merging dice over, fuses them, and sends the result back. */
interface SmithAnim {
  start: number;
  spot: THREE.Vector3;
  inputs: { mesh: THREE.Object3D; from: THREE.Vector3; angle: number; spin: THREE.Vector3 }[];
  outputs: { ghost: THREE.Object3D; target: DieVisual }[];
  flashed: boolean;
  label: string;
}

const SMITH = { pull: 0.8, swirl: 0.6, pop: 0.2, back: 0.8 };
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

/** A short effect on the table: a sparkle, a flying coin, a glowing ring. */
interface Fx {
  start: number;
  dur: number;
  obj: THREE.Object3D;
  step: (k: number) => void;
  end?: () => void;
}

/** Colors for the sets of dice Tobble points out. */
const GROUP_COLORS = ['#9fe0ff', '#ff9ad5', '#b6f27a', '#ffd27a', '#c9a6ff', '#ff9a5a'];
const MAX_FX = 400;

let sparkTex: THREE.Texture | null = null;
const sparkMats = new Map<string, THREE.SpriteMaterial>();
/** A soft four-pointed glint, tinted per use. */
function sparkMaterial(color: string): THREE.SpriteMaterial {
  if (!sparkTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.moveTo(32, 2); g.lineTo(36, 28); g.lineTo(62, 32); g.lineTo(36, 36);
    g.lineTo(32, 62); g.lineTo(28, 36); g.lineTo(2, 32); g.lineTo(28, 28);
    g.closePath();
    g.fill();
    sparkTex = new THREE.CanvasTexture(c);
  }
  let m = sparkMats.get(color);
  if (!m) {
    m = new THREE.SpriteMaterial({ map: sparkTex, color, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true });
    sparkMats.set(color, m);
  }
  return m;
}

const coinGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.035, 20);
const goldMat = new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: 0.6, roughness: 0.3, emissive: new THREE.Color('#8a5a00'), emissiveIntensity: 0.6, fog: false });
const tokenMat = new THREE.MeshStandardMaterial({ color: '#9fe0ff', metalness: 0.2, roughness: 0.4, emissive: new THREE.Color('#3a8ab0'), emissiveIntensity: 0.8, fog: false });
const ringGeo = new THREE.RingGeometry(0.55, 0.7, 40);

export interface LandInfo {
  position: THREE.Vector3;
  payout: number;
  big: boolean;
  event: RollEvent;
}

/** The cozy table: the hand die in the middle, the pile around it, helpers standing behind. */
export class TableScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private hand: DieVisual | null = null;
  private pile: DieVisual[] = [];
  /** Themed dice from mystery bags, in the order of game.ownedMystery(). */
  private mystery: DieVisual[] = [];
  /** Coin case coins, in the order of game.visibleCase(). */
  private cased: DieVisual[] = [];
  /** A warm ring on the felt under the die in your hand. */
  private handRing: THREE.Mesh;
  /** Hired helpers standing around the table. */
  /** Helpers are upright cut-outs that turn to face the camera (so they stand behind the table, not through it). */
  private helperSprites = new Map<string, { sprite: THREE.Mesh; base: THREE.Vector3; hop: number; lean: number }>();
  private helperSignature = '';
  private stress: StressDie[] = [];
  private signature = '';
  private clock = new THREE.Clock();
  /** The arcade token coin that decides Tokens; it appears once a d4 is in your hand. */
  private tokenCoin: TokenCoin | null = null;
  onLand: (info: LandInfo) => void = () => {};
  /** The token coin landed heads and paid this many Tokens. */
  onTokens?: (amount: number, at: THREE.Vector3) => void;
  /** Called when physics dice knock into something. */
  onImpact: (strength: number) => void = () => {};
  private physics: TablePhysics | null = null;
  /** Called when Old Marrow finishes fusing dice, with where and what came out. */
  onSmith: (position: THREE.Vector3, label: string) => void = () => {};
  private smithPending = false;
  private smithAnims: SmithAnim[] = [];
  private smithLight = new THREE.PointLight('#ffb070', 0, 7, 1.5);
  private room: Room;
  private post: PostFx;
  /** Called when a helper has something to say: Wren's reroll, Marlo's share, Tobble's Tokens. */
  onHelperNote: (position: THREE.Vector3, text: string, kind: 'charm' | 'bank' | 'tokens') => void = () => {};
  private fx: Fx[] = [];
  private camBase = new THREE.Vector3(0, 8.6, 10);
  private shake = { start: -10, length: 0, strength: 0 };
  private lastNote = { bank: -10, tokens: -10, charm: -10 };

  constructor(private canvas: HTMLCanvasElement, private game: Game) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color('#1e130d');
    this.scene.fog = new THREE.Fog('#1e130d', 24, 48);
    // Soft reflections for glossy dice and brass.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);

    this.scene.add(new THREE.HemisphereLight('#ffe9c9', '#3a2418', 0.55));
    const lamp = new THREE.SpotLight('#ffd9a0', 115, 32, Math.PI / 4, 0.9, 1.6);
    lamp.position.set(-2, 10, 2.5);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.radius = 5;
    lamp.shadow.bias = -0.0004;
    this.scene.add(lamp, lamp.target);
    const fill = new THREE.PointLight('#ff9a5a', 10, 22);
    fill.position.set(6, 3, -3);
    this.scene.add(fill);
    this.room = buildRoom(this.scene);
    this.handRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 48),
      new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: new THREE.Color('#ffb84a'), emissiveIntensity: 0.6, transparent: true, opacity: 0.75 }),
    );
    this.scene.add(this.smithLight);
    this.handRing.rotation.x = -Math.PI / 2;
    this.handRing.position.y = 0.02;
    this.scene.add(this.handRing);

    this.post = new PostFx(this.renderer, this.scene, this.camera);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h);
    this.camera.aspect = w / h;
    // Pull back on narrow screens so the whole table stays in view.
    const pull = Math.max(1, 1.5 / this.camera.aspect);
    this.camBase.set(0, CAM.y * pull, CAM.z * pull);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(CAM.look);
    this.camera.updateProjectionMatrix();
  }

  /** Turns the physics table on or off. */
  setPhysics(on: boolean): void {
    if (on === !!this.physics) return;
    if (on) {
      this.physics = new TablePhysics();
      this.physics.onImpact = (v) => this.onImpact(v);
    } else {
      this.physics?.clear();
      this.physics = null;
    }
    this.signature = '';
  }

  /** Milliseconds the last physics throw took to simulate (0 when physics is off). */
  physicsSimMs(): number {
    return this.physics?.lastSimMs ?? 0;
  }

  /** Converts a world position to canvas pixel coordinates. */
  project(position: THREE.Vector3): { x: number; y: number } {
    const p = position.clone().project(this.camera);
    return {
      x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight,
    };
  }

  private pileSlots(count: number): THREE.Vector3[] {
    // Rings around the hand die.
    const slots: THREE.Vector3[] = [];
    let ring = 0;
    while (slots.length < count) {
      const radius = 1.35 + ring * 1.05;
      const perRing = Math.floor((2 * Math.PI * radius) / 1.15);
      for (let i = 0; i < perRing && slots.length < count; i++) {
        const a = (i / perRing) * Math.PI * 2 + ring * 0.4;
        const x = Math.cos(a) * radius;
        const z = Math.sin(a) * radius * 0.85 + 0.3;
        slots.push(new THREE.Vector3(x, 0, z));
      }
      ring++;
      if (ring > 6) break;
    }
    return slots;
  }

  /** Mystery dice sit in a ring near the rim, the best ones at the front. */
  private mysterySlots(count: number): THREE.Vector3[] {
    const slots: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      // Alternate left and right of the front of the table.
      const step = (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      const a = Math.PI / 2 + (step * 2 * Math.PI) / 30;
      slots.push(new THREE.Vector3(Math.cos(a) * MYSTERY_RING, 0, Math.sin(a) * MYSTERY_RING * 0.85 + 0.3));
    }
    return slots;
  }

  /** Coin case coins lie in two short rows near the front edge of the table. */
  private casedSlots(count: number): THREE.Vector3[] {
    const slots: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 7);
      const col = i % 7;
      slots.push(new THREE.Vector3(-3.3 + col * 1.1, 0, 3.7 + row * 0.9));
    }
    return slots;
  }

  /** Rebuilds the meshes when the set of owned dice changes. */
  private sync(): void {
    const s = this.game.state;
    const caseIds = this.game.visibleCase();
    const themed = this.game.ownedMystery().slice(0, MYSTERY_VISIBLE);
    // With mystery dice on the outer ring, the pile keeps to the three rings inside it.
    const cap = themed.length ? Math.min(BAL.maxVisiblePileDice, 38) : BAL.maxVisiblePileDice;
    const visible: { tier: number; grade: number }[] = [];
    for (let tier = DICE.length - 1; tier >= 0; tier--) {
      for (let grade = gradesFor(tier).length - 1; grade >= 0; grade--) {
        for (let i = 0; i < s.pile[tier][grade] && visible.length < cap; i++) {
          visible.push({ tier, grade });
        }
      }
    }
    const signature = `${s.handTier}:${s.handGrade}|${visible.map((v) => `${v.tier}${v.grade}`).join('')}|${themed.map((m) => `${m.def.id}${m.own.chase ? '*' : ''}`).join(',')}|${caseIds.join(',')}`;
    if (signature === this.signature) return;
    this.signature = signature;

    this.physics?.finishPlayback();
    const before = [this.hand, ...this.pile].filter((d): d is DieVisual => !!d);
    const old = [...before, ...this.mystery, ...this.cased].filter((d) => d.physical);
    for (const d of [this.hand, ...this.pile, ...this.mystery, ...this.cased]) {
      if (!d) continue;
      this.scene.remove(d.mesh);
      d.dispose();
    }
    this.hand = new DieVisual(s.handTier, s.handGrade, new THREE.Vector3(0, 0, 0.3));
    this.scene.add(this.hand.mesh);
    // Coin case coins take the next places in the pile's rings, after the dice.
    const slots = this.pileSlots(visible.length + caseIds.length);
    this.pile = visible.slice(0, slots.length).map((v, i) => new DieVisual(v.tier, v.grade, slots[i]));
    for (const d of this.pile) this.scene.add(d.mesh);
    const ring = this.mysterySlots(themed.length);
    this.mystery = themed.map(({ def, own }, i) => {
      const look = THEMES.find((t) => t.id === def.theme)!.look;
      return new DieVisual(def.tier, 0, ring[i], DIE_SCALE, { id: def.id, ...look, chase: own.chase });
    });
    for (const d of this.mystery) this.scene.add(d.mesh);
    const fallback = this.casedSlots(caseIds.length);
    const casedAt = caseIds.map((_, i) => slots[visible.length + i] ?? fallback[i]);
    this.cased = caseIds.map((id, i) => {
      const def = THEMED_COINS.find((c) => c.id === id)!;
      return new DieVisual(0, 1, casedAt[i], DIE_SCALE * 0.8, {
        id: `case:${id}`, color: def.color, ink: def.ink, glyph: def.glyph,
        roughness: 0.3, metalness: 0.7, glow: 0, opacity: 1, chase: false,
      });
    });
    for (const d of this.cased) this.scene.add(d.mesh);
    if (this.physics) this.placeForPhysics(old);
    if (this.smithPending) {
      this.smithPending = false;
      this.startSmith(before, [this.hand, ...this.pile]);
    }
  }

  /** Old Marrow just auto-merged: the next rebuild shows him doing it. */
  smithMerged(): void {
    this.smithPending = true;
  }

  /** Works out which dice went into the merge and which came out, and starts the animation. */
  private startSmith(before: DieVisual[], after: DieVisual[]): void {
    const smith = this.helperSprites.get('smith');
    if (!smith || this.smithAnims.length >= 3) return;
    const used = new Set<DieVisual>();
    const produced: DieVisual[] = [];
    for (const d of after) {
      const match = before.find((o) => !used.has(o) && o.tier === d.tier && o.grade === d.grade);
      if (match) used.add(match);
      else produced.push(d);
    }
    const consumed = before.filter((o) => !used.has(o)).slice(0, 16);
    if (!consumed.length && !produced.length) return;
    // His workspot: on the felt, in front of where he stands.
    const spot = new THREE.Vector3(smith.base.x, 0, smith.base.z).setLength(5.1);
    spot.y = 0.45;
    const inputs = consumed.map((o, i) => {
      o.mesh.visible = true;
      this.scene.add(o.mesh);
      const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3);
      return { mesh: o.mesh, from: o.mesh.position.clone(), angle: (i / Math.max(1, consumed.length)) * Math.PI * 2, spin };
    });
    const outputs = produced.map((d) => {
      const ghost = d.mesh.clone();
      ghost.visible = false;
      this.scene.add(ghost);
      d.mesh.visible = false;
      return { ghost, target: d };
    });
    const name = (d: DieVisual) => (d.tier === 0 ? `${gradeName(0, d.grade)} coin` : `${gradeName(d.tier, d.grade)} ${DICE[d.tier].name}`);
    const label = produced.length ? produced.map(name).join(', ') : 'Merged';
    smith.hop = this.clock.getElapsedTime();
    smith.lean = smith.hop;
    this.smithAnims.push({ start: this.clock.getElapsedTime(), spot, inputs, outputs, flashed: false, label });
  }

  private updateSmith(now: number): void {
    let glow = 0;
    this.smithAnims = this.smithAnims.filter((a) => {
      const t = now - a.start;
      const fuse = SMITH.pull + SMITH.swirl;
      if (t < fuse) {
        for (const inp of a.inputs) {
          const ring = new THREE.Vector3(Math.cos(inp.angle), 0, Math.sin(inp.angle));
          let pos: THREE.Vector3;
          if (t < SMITH.pull) {
            // Pulled across the table in a little hop.
            const k = ease(t / SMITH.pull);
            pos = inp.from.clone().lerp(a.spot.clone().addScaledVector(ring, 0.8), k);
            pos.y += Math.sin(k * Math.PI) * 1.1;
          } else {
            // Swirl together into one point.
            const k = (t - SMITH.pull) / SMITH.swirl;
            const turn = inp.angle + k * Math.PI * 3;
            pos = a.spot.clone().add(new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(0.8 * (1 - k)));
            pos.y += 0.4 * k;
            inp.mesh.scale.setScalar(inp.mesh.scale.x * (1 - 0.02));
          }
          inp.mesh.position.copy(pos);
          inp.mesh.rotation.x += inp.spin.x;
          inp.mesh.rotation.y += inp.spin.y + 0.1;
          inp.mesh.rotation.z += inp.spin.z;
        }
      } else if (!a.flashed) {
        a.flashed = true;
        for (const inp of a.inputs) {
          this.scene.remove(inp.mesh);
          (inp.mesh.userData.die as DieVisual | undefined)?.dispose();
        }
        for (const out of a.outputs) {
          out.ghost.visible = true;
          out.ghost.position.copy(a.spot);
        }
        const smith = this.helperSprites.get('smith');
        if (smith) smith.hop = now;
        this.onSmith(a.spot.clone(), a.label);
      }
      // Flash of the forge as the dice fuse.
      if (t >= fuse - 0.15 && t < fuse + 0.5) glow = Math.max(glow, 14 * (1 - Math.abs(t - fuse) / 0.5));
      if (t >= fuse) {
        const tb = t - fuse;
        for (const out of a.outputs) {
          const s = out.target.scale;
          if (tb < SMITH.pop) {
            const k = tb / SMITH.pop;
            out.ghost.scale.setScalar(s * (k < 0.7 ? (k / 0.7) * 1.25 : 1.25 - ((k - 0.7) / 0.3) * 0.25));
            out.ghost.rotation.y += 0.15;
          } else {
            // Sent back to its place in the pile, or to your hand.
            out.ghost.scale.setScalar(s);
            const k = ease(Math.min(1, (tb - SMITH.pop) / SMITH.back));
            const pos = a.spot.clone().lerp(out.target.mesh.position, k);
            pos.y += Math.sin(k * Math.PI) * 1.2;
            out.ghost.position.copy(pos);
            out.ghost.quaternion.slerp(out.target.mesh.quaternion, Math.min(1, k * 1.5));
          }
        }
        if (tb >= SMITH.pop + SMITH.back) {
          for (const out of a.outputs) {
            this.scene.remove(out.ghost);
            out.target.mesh.visible = true;
          }
          return false;
        }
      }
      return true;
    });
    const first = this.smithAnims[0];
    if (first) this.smithLight.position.set(first.spot.x, first.spot.y + 0.8, first.spot.z);
    this.smithLight.intensity = glow;
  }

  /** Keeps dice where they lay, and finds room for new ones. */
  private placeForPhysics(old: DieVisual[]): void {
    const dice = [this.hand!, ...this.pile, ...this.mystery, ...this.cased];
    const used = new Set<DieVisual>();
    const taken: { p: THREE.Vector3; r: number }[] = [];
    const fresh: DieVisual[] = [];
    for (const d of dice) {
      const match = old.find((o) => !used.has(o) && o.tier === d.tier && o.grade === d.grade && o.skin?.id === d.skin?.id);
      if (!match) {
        fresh.push(d);
        continue;
      }
      used.add(match);
      d.mesh.position.copy(match.mesh.position);
      d.mesh.quaternion.copy(match.mesh.quaternion);
      d.correction.copy(match.correction);
      taken.push({ p: d.mesh.position, r: 0.6 * d.scale });
    }
    for (const d of fresh) {
      const r = 0.6 * d.scale;
      const free = (p: THREE.Vector3) => taken.every((t) => t.p.distanceTo(p) > t.r + r + 0.1);
      let spot = d.mesh.position.clone();
      for (let i = 0; i < 200 && !free(spot); i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = Math.random() * 5;
        spot = new THREE.Vector3(Math.cos(a) * dist, d.mesh.position.y, Math.sin(a) * dist);
        if (spot.x < -3.2) spot.x = -spot.x;
      }
      spot.y += 0.6; // drop in from just above the felt
      d.mesh.position.copy(spot);
      taken.push({ p: d.mesh.position, r });
    }
    this.physics!.setDice(dice);
    this.physics!.settle(this.clock.getElapsedTime());
  }

  /** Starts the tumble animations for a roll the game has already decided. */
  showRoll(e: RollEvent): void {
    this.sync();
    const now = this.clock.getElapsedTime();
    const hand = this.hand;
    const land = () => {
      if (!hand) return;
      this.onLand({ position: hand.labelPosition(), payout: e.total, big: true, event: e });
      this.marloCollects(e);
      this.tobbleSpots(e);
    };
    const roller = this.helperSprites.get('roller');
    if (roller && !e.manual) this.pipThrows();
    // The token coin flips with every roll and pays when it lands.
    if (this.tokenCoin && e.tokenHeads !== null) {
      const paid = e.tokens;
      this.tokenCoin.flip(e.tokenHeads, now, this.game.rollTime() * 0.8, () => {
        if (paid > 0) this.onTokens?.(paid, this.tokenCoin!.mesh.position);
      });
    }

    // Dice Wren charmed this roll (a few at most, so the table stays readable).
    const charms = new Map<DieVisual, DieResult>();
    if (this.helperSprites.has('charmer')) {
      if (hand && e.hand.charmed !== undefined) charms.set(hand, e.hand);
      e.pile.forEach((r, i) => {
        const d = this.pile[i];
        if (charms.size < 4 && r.charmed !== undefined && d && d.tier === r.tier && d.grade === r.grade) charms.set(d, r);
      });
    }
    let notes = 0;
    const charmHit = (d: DieVisual, r: DieResult) => this.wrenCharms(d, r, notes++ < 1);

    if (this.physics) {
      const throws: Throw[] = [];
      if (hand) throws.push({ visual: hand, face: e.hand.face, onLand: land });
      e.pile.forEach((r, i) => {
        const d = this.pile[i];
        if (d && d.tier === r.tier && d.grade === r.grade) throws.push({ visual: d, face: r.face });
      });
      e.mystery.forEach((r, i) => {
        const d = this.mystery[i];
        if (d && d.skin?.id === r.id) throws.push({ visual: d, face: r.face });
      });
      e.cased.forEach((r, i) => {
        const d = this.cased[i];
        if (d && d.skin?.id === `case:${r.id}`) throws.push({ visual: d, face: r.heads ? 1 : 0 });
      });
      this.physics.throwDice(throws, now, this.game.rollTime() * 0.92, roller && !e.manual ? roller.base : undefined);
      // Wren's sparkles chase the charmed dice while they tumble.
      for (const [d, r] of charms) this.wrenTrail(d, 0.55, () => charmHit(d, r));
      return;
    }
    const duration = this.game.rollTime() * 0.8;
    // A charmed die first shows the low face, then Wren's sparkles make it tumble again.
    const roll = (d: DieVisual, r: DieResult, length: number, onLand?: () => void) => {
      if (!charms.has(d) || r.charmed === undefined) {
        d.roll(r.face, now, length, onLand);
        return;
      }
      const first = length * 0.58;
      this.wrenTrail(d, first);
      d.roll(r.charmed, now, first, () => {
        charmHit(d, r);
        d.roll(r.face, this.clock.elapsedTime, length * 0.4, onLand, 0.45);
      });
    };
    if (hand) roll(hand, e.hand, duration, land);
    e.pile.forEach((r, i) => {
      const d = this.pile[i];
      if (d && d.tier === r.tier && d.grade === r.grade) roll(d, r, duration * (0.85 + Math.random() * 0.15));
    });
    e.mystery.forEach((r, i) => {
      const d = this.mystery[i];
      if (d && d.skin?.id === r.id) d.roll(r.face, now, duration * (0.85 + Math.random() * 0.15));
    });
    e.cased.forEach((r, i) => {
      const d = this.cased[i];
      if (d && d.skin?.id === `case:${r.id}`) d.roll(r.heads ? 1 : 0, now, duration * (0.85 + Math.random() * 0.15));
    });
  }

  // ---------- celebrations ----------

  /** A burst of glints, rings and a little camera bump for a big moment at the table. */
  celebrate(kind: 'tier' | 'grade' | 'combo' | 'record' | 'goal'): void {
    const hand = this.hand;
    const at = hand ? hand.mesh.position.clone().setY(0.6) : new THREE.Vector3(0, 0.6, 0.3);
    const now = this.clock.elapsedTime;
    const big = kind === 'tier';
    const colors = kind === 'combo' ? ['#9fe0ff', '#ff9ad5', '#c9a6ff'] : ['#ffd27a', '#fff1c8', '#ffb070'];
    const count = big ? 46 : kind === 'grade' || kind === 'combo' ? 24 : 14;
    for (let i = 0; i < count; i++) this.burst(at, colors[i % colors.length], 1, big ? 2.6 : 1.6, big ? 0.55 : 0.4);
    this.shockRing(at, colors[0], big ? 7 : 4.5, big ? 0.9 : 0.6, 0);
    if (big) this.shockRing(at, colors[1], 5, 0.8, 0.15);
    const strength = big ? 0.16 : kind === 'combo' ? 0.08 : kind === 'grade' ? 0.05 : 0;
    if (strength > 0) this.shake = { start: now, length: big ? 0.45 : 0.3, strength };
    if (big || kind === 'grade') {
      // Everyone at the table hops along.
      for (const h of this.helperSprites.values()) h.hop = now + Math.random() * 0.15;
    }
  }

  /** A ring of light that spreads out over the felt and fades. */
  private shockRing(at: THREE.Vector3, color: string, size: number, dur: number, delay: number): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    this.addFx({
      start: this.clock.elapsedTime + delay,
      dur,
      obj: ring,
      step: (k) => {
        ring.position.set(at.x, 0.04, at.z);
        ring.scale.setScalar(0.5 + (size - 0.5) * (1 - (1 - k) ** 3));
        mat.opacity = 0.9 * (1 - k);
      },
      end: () => mat.dispose(),
    });
  }

  // ---------- helper jobs ----------

  /** Where a helper holds things: in front of them, at about hand height. */
  private helperHand(id: string): THREE.Vector3 {
    const h = this.helperSprites.get(id)!;
    const p = new THREE.Vector3(h.base.x, 0, h.base.z).multiplyScalar(6.75 / 7.3);
    p.y = h.sprite.position.y - HELPER_H * 0.32;
    return p;
  }

  /** Just above a helper's head, for what they say. */
  private helperHead(id: string): THREE.Vector3 {
    return this.helperSprites.get(id)!.sprite.position.clone().setY(this.helperSprites.get(id)!.base.y + HELPER_H / 2 + 0.2);
  }

  private addFx(fx: Fx): void {
    if (this.fx.length >= MAX_FX) return;
    fx.obj.visible = false;
    this.scene.add(fx.obj);
    this.fx.push(fx);
  }

  private updateFx(now: number): void {
    this.fx = this.fx.filter((f) => {
      const t = now - f.start;
      if (t < 0) return true;
      f.obj.visible = true;
      const k = Math.min(1, t / f.dur);
      f.step(k);
      if (k < 1) return true;
      this.scene.remove(f.obj);
      f.end?.();
      return false;
    });
  }

  private sparkle(color: string, size: number): THREE.Sprite {
    const s = new THREE.Sprite(sparkMaterial(color));
    s.scale.setScalar(size);
    return s;
  }

  /** Sends something along an arc from one place to another. */
  private fly(
    obj: THREE.Object3D,
    from: () => THREE.Vector3,
    to: () => THREE.Vector3,
    delay: number,
    dur: number,
    height: number,
    end?: () => void,
    spin = false,
  ): void {
    let a: THREE.Vector3 | null = null;
    this.addFx({
      start: this.clock.elapsedTime + delay,
      dur,
      obj,
      step: (k) => {
        a ??= from().clone();
        const e = ease(k);
        obj.position.copy(a).lerp(to(), e);
        obj.position.y += Math.sin(k * Math.PI) * height;
        if (spin) {
          obj.rotation.x += 0.25;
          obj.rotation.z += 0.12;
        }
      },
      end,
    });
  }

  /** A little puff of glints. */
  private burst(at: THREE.Vector3, color: string, count: number, radius: number, size = 0.3): void {
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize();
      const sp = this.sparkle(color, size);
      const r = radius * (0.6 + Math.random() * 0.6);
      this.addFx({
        start: this.clock.elapsedTime,
        dur: 0.45 + Math.random() * 0.25,
        obj: sp,
        step: (k) => {
          sp.position.copy(at).addScaledVector(dir, r * (1 - (1 - k) ** 2));
          sp.scale.setScalar(size * (1 - k));
        },
      });
    }
  }

  /** A glowing ring on the felt that follows a die. */
  private glowRing(d: DieVisual, color: string, delay: number, dur: number): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    this.addFx({
      start: this.clock.elapsedTime + delay,
      dur,
      obj: ring,
      step: (k) => {
        ring.position.set(d.mesh.position.x, 0.03, d.mesh.position.z);
        ring.scale.setScalar(k < 0.15 ? 0.4 + (k / 0.15) * 0.8 : 1.2 - Math.min(1, (k - 0.15) / 0.2) * 0.2);
        mat.opacity = k < 0.7 ? 0.95 : 0.95 * (1 - (k - 0.7) / 0.3);
      },
      end: () => mat.dispose(),
    });
  }

  private note(kind: 'charm' | 'bank' | 'tokens', position: THREE.Vector3, text: string, force: boolean, gap: number): void {
    const now = this.clock.elapsedTime;
    if (!force && now - this.lastNote[kind] < gap) return;
    this.lastNote[kind] = now;
    this.onHelperNote(position, text, kind);
  }

  private fmt(n: number): string {
    return formatNumber(n, this.game.state.settings.numberFormat);
  }

  /** Pip leans in and flicks the dice onto the felt. */
  private pipThrows(): void {
    const pip = this.helperSprites.get('roller')!;
    const now = this.clock.elapsedTime;
    pip.hop = now;
    pip.lean = now;
    const from = this.helperHand('roller');
    const to = (this.hand?.mesh.position ?? new THREE.Vector3()).clone();
    to.y = 0.4;
    for (let i = 0; i < 4; i++) this.fly(this.sparkle('#fff1c8', 0.28 - i * 0.04), () => from, () => to, i * 0.03, 0.3, 0.8);
  }

  /** Wren's sparkles drift from her to a die she is charming. */
  private wrenTrail(d: DieVisual, travel: number, onArrive?: () => void): void {
    const from = this.helperHand('charmer');
    const wren = this.helperSprites.get('charmer')!;
    wren.lean = this.clock.elapsedTime;
    const to = () => d.mesh.position.clone().setY(d.mesh.position.y + 0.3);
    const lead = Math.max(0.2, travel - 0.05);
    for (let i = 0; i < 5; i++) {
      this.fly(this.sparkle(i === 0 ? '#b6f27a' : '#8fd18a', 0.42 - i * 0.06), () => from, to, i * 0.04, lead, 1.4, i === 0 ? onArrive : undefined);
    }
  }

  /** The charm lands: a green puff, a hop from Wren, and the face she rolled away. */
  private wrenCharms(d: DieVisual, r: DieResult, speak: boolean): void {
    const wren = this.helperSprites.get('charmer');
    if (wren) wren.hop = this.clock.elapsedTime;
    this.burst(d.mesh.position.clone().setY(d.mesh.position.y + 0.3), '#b6f27a', 10, 0.8);
    if (speak && r.charmed !== undefined && r.face > r.charmed) this.note('charm', d.labelPosition(), `${r.charmed} → ${r.face}`, false, 0.9);
  }

  /** Marlo gathers the takings: coins hop from the dice into his bag. */
  private marloCollects(e: RollEvent): void {
    const marlo = this.helperSprites.get('banker');
    if (!marlo) return;
    const bag = this.helperHand('banker');
    const sources = [this.hand, ...this.pile.slice(0, 4)].filter((d): d is DieVisual => !!d);
    const share = e.total * (1 - 1 / (1 + 0.15 * this.game.state.helpers.banker));
    sources.forEach((d, i) => {
      const last = i === sources.length - 1;
      const end = () => {
        marlo.hop = this.clock.elapsedTime;
        this.burst(bag, '#ffd27a', 3, 0.35, 0.22);
        if (last) this.note('bank', this.helperHead('banker'), `+${this.fmt(share)}`, e.manual, 2.5);
      };
      this.fly(new THREE.Mesh(coinGeo, goldMat), () => d.labelPosition(), () => bag, 0.05 + i * 0.08, 0.75, 1.6, i === 0 || last ? end : undefined, true);
    });
  }

  /** Tobble spots the combos: he points them out, the matching dice glow, and their Tokens come to him. */
  private tobbleSpots(e: RollEvent): void {
    const tob = this.helperSprites.get('spotter');
    if (!tob || !e.combo.groups.length) return;
    const now = this.clock.elapsedTime;
    tob.hop = now;
    tob.lean = now;
    const eye = this.helperHand('spotter');
    const visualFor = (index: number): DieVisual | null => {
      if (index === 0) return this.hand;
      const d = this.pile[index - 1];
      const r = e.pile[index - 1];
      return d && r && d.tier === r.tier && d.grade === r.grade ? d : null;
    };
    const spotted: DieVisual[] = [];
    e.combo.groups.slice(0, 6).forEach((group, gi) => {
      const color = GROUP_COLORS[gi % GROUP_COLORS.length];
      const dice = group.map(visualFor).filter((d): d is DieVisual => !!d);
      if (!dice.length) return;
      // A glint flies from Tobble to the set, then each die in it lights up.
      this.fly(this.sparkle(color, 0.4), () => eye, () => dice[0].labelPosition(), gi * 0.08, 0.3, 0.6);
      dice.forEach((d, j) => this.glowRing(d, color, 0.3 + gi * 0.08 + j * 0.04, 1.3));
      spotted.push(...dice);
    });
    if (!spotted.length) return;
    const n = Math.min(8, Math.max(1, Math.round(e.tokens)));
    for (let i = 0; i < n; i++) {
      const d = spotted[i % spotted.length];
      const last = i === n - 1;
      const end = () => {
        tob.hop = this.clock.elapsedTime;
        if (last && e.tokens > 0) this.note('tokens', this.helperHead('spotter'), `+${this.fmt(e.tokens)} Tokens`, e.manual, 1.5);
      };
      this.fly(new THREE.Mesh(coinGeo, tokenMat), () => d.labelPosition(), () => eye, 0.6 + i * 0.07, 0.7, 1.4, i === 0 || last ? end : undefined, true);
    }
  }

  /** Adds a standing figure for every hired helper, around the back of the table. */
  private syncHelpers(): void {
    const hired = HELPERS.filter((h) => this.game.state.helpers[h.id] > 0);
    const signature = hired.map((h) => h.id).join(',');
    if (signature === this.helperSignature) return;
    this.helperSignature = signature;
    for (const { sprite } of this.helperSprites.values()) this.scene.remove(sprite);
    this.helperSprites.clear();
    HELPERS.forEach((h, i) => {
      if (!this.game.state.helpers[h.id]) return;
      const tex = new THREE.CanvasTexture(portrait(h));
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Mesh(helperPlane, new THREE.MeshBasicMaterial({ map: tex, fog: false, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
      sprite.rotation.order = 'YXZ';
      const a = (-160 + i * 35) * (Math.PI / 180);
      const base = new THREE.Vector3(Math.cos(a) * 7.45, HELPER_Y, Math.sin(a) * 7.45);
      sprite.position.copy(base);
      sprite.rotation.y = Math.atan2(this.camBase.x - base.x, this.camBase.z - base.z);
      this.scene.add(sprite);
      this.helperSprites.set(h.id, { sprite, base, hop: -10, lean: -10 });
    });
  }

  setStressDice(count: number): void {
    for (const d of this.stress) this.scene.remove(d.mesh);
    this.stress = [];
    const side = Math.ceil(Math.sqrt(count));
    for (let i = 0; i < count; i++) {
      const x = ((i % side) / Math.max(1, side - 1) - 0.5) * 9;
      const z = (Math.floor(i / side) / Math.max(1, side - 1) - 0.5) * 7;
      const d = new StressDie(new THREE.Vector3(x, 0, z));
      this.stress.push(d);
      this.scene.add(d.mesh);
    }
  }

  stressCount(): number {
    return this.stress.length;
  }

  render(): void {
    this.sync();
    const now = this.clock.getElapsedTime();
    this.physics?.update(now);
    this.hand?.update(now);
    if (this.hand) this.handRing.position.set(this.hand.mesh.position.x, 0.02, this.hand.mesh.position.z);
    this.syncHelpers();
    let k = 0;
    for (const h of this.helperSprites.values()) {
      // A gentle sway, a little hop when they do their job, and a lean towards the table.
      const t = now - h.hop;
      const hop = t >= 0 && t < 0.35 ? Math.sin((t / 0.35) * Math.PI) * 0.35 : 0;
      h.sprite.position.y = h.base.y + Math.sin(now * 1.6 + k++ * 1.3) * 0.04 + hop;
      const tl = now - h.lean;
      const lean = tl >= 0 && tl < 0.5 ? Math.sin((tl / 0.5) * Math.PI) * 0.16 : 0;
      h.sprite.rotation.z = h.base.x < -0.5 ? -lean : h.base.x > 0.5 ? lean : 0;
    }
    for (const d of this.pile) d.update(now);
    for (const d of this.cased) d.update(now);
    for (const d of this.mystery) {
      d.update(now);
      d.shimmer(now);
    }
    if (this.game.state.handTier > 0 && !this.tokenCoin) {
      this.tokenCoin = new TokenCoin(new THREE.Vector3(3.3, 0, 2.6));
      this.scene.add(this.tokenCoin.mesh);
    } else if (this.game.state.handTier === 0 && this.tokenCoin) {
      this.scene.remove(this.tokenCoin.mesh);
      this.tokenCoin.dispose();
      this.tokenCoin = null;
    }
    this.tokenCoin?.update(now);
    this.updateSmith(now);
    this.updateFx(now);
    for (const d of this.stress) d.update(now);
    const ts = now - this.shake.start;
    if (ts >= 0 && ts < this.shake.length) {
      const k = this.shake.strength * (1 - ts / this.shake.length);
      this.camera.position.set(this.camBase.x + (Math.random() - 0.5) * k, this.camBase.y + (Math.random() - 0.5) * k, this.camBase.z);
    } else {
      this.camera.position.copy(this.camBase);
    }
    this.room.update(now);
    this.post.render();
  }

  /** Glow and vignette on or off (for slower devices). */
  setFancy(on: boolean): void {
    this.post.enabled = on;
  }
}
