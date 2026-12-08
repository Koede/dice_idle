import * as THREE from 'three';
import { DICE } from '../core/data';
import { BALL_RADIUS, isBall, isPoly, polyShape } from './shapes';

// Dice meshes. The game logic decides each result first; the mesh is then
// animated so that the chosen face ends up on top.

const GRADE_LOOK = [
  { roughness: 0.85, metalness: 0.0, emissive: 0.0 }, // Rough: matte
  { roughness: 0.35, metalness: 0.15, emissive: 0.0 }, // Polished: glossy
  { roughness: 0.15, metalness: 0.3, emissive: 0.35 }, // Flawless: glowing
];

const TIER_COLORS = ['#e2b23c', '#d9774a', '#f3ead8', '#4f93c9', '#9270cc', '#56a872', '#cc4f55', '#2e6e73'];
/** Every die on the table is drawn at this size, hand die included. */
export const DIE_SCALE = 0.8;
/** Coin denominations: Copper, Silver, Gold. Grade -1 is Gold. */
const COIN_COLORS = ['#b8733a', '#cfd4d8', '#e2b23c'];
const COIN_INK = ['#3d1d08', '#2f3438', '#5b3b06'];
const COIN_HEADS = ['.1', '.3', '1'];
const INK = ['#5b3b06', '#4a1c0a', '#3a2a1a', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#f2c95c'];

const textureCache = new Map<string, THREE.CanvasTexture>();

function faceTexture(label: string, bg: string, ink: string): THREE.CanvasTexture {
  const key = `${label}|${bg}|${ink}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = ink;
  ctx.font = 'bold 84px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

/** A number on a clear background, for decals on the polyhedral dice. 6 and 9 get an underline. */
function labelTexture(label: string, ink: string): THREE.CanvasTexture {
  const key = `decal|${label}|${ink}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ink;
  const size = label.length > 1 ? 66 : 84;
  ctx.font = `bold ${size}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 66);
  if (label === '6' || label === '9') ctx.fillRect(44, 104, 40, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

const decalMaterials = new Map<string, THREE.MeshStandardMaterial>();

function decalMaterial(tier: number, grade: number, value: number): THREE.MeshStandardMaterial {
  const key = `${tier}:${grade}:${value}`;
  let m = decalMaterials.get(key);
  if (m) return m;
  const look = GRADE_LOOK[Math.max(0, grade)];
  m = new THREE.MeshStandardMaterial({
    map: labelTexture(String(value), INK[tier]),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    roughness: look.roughness,
    metalness: look.metalness,
  });
  decalMaterials.set(key, m);
  return m;
}

const decalGeometry = new THREE.PlaneGeometry(1, 1);

const geometryCache = new Map<number, THREE.BufferGeometry>();
const materialCache = new Map<string, THREE.Material | THREE.Material[]>();

function geometryFor(tier: number): THREE.BufferGeometry {
  let g = geometryCache.get(tier);
  if (g) return g;
  if (tier === 0) g = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 32);
  else if (tier === 1) g = new THREE.TetrahedronGeometry(0.62);
  else if (tier === 2) g = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  else if (isPoly(tier)) g = polyShape(tier).geometry;
  else g = new THREE.SphereGeometry(BALL_RADIUS, 32, 20);
  geometryCache.set(tier, g);
  return g;
}

function standard(tier: number, grade: number, label?: string): THREE.MeshStandardMaterial {
  const coin = tier === 0;
  const look = coin ? GRADE_LOOK[1] : GRADE_LOOK[Math.max(0, grade)];
  const g = grade < 0 ? 2 : grade;
  const color = coin ? COIN_COLORS[g] : TIER_COLORS[tier];
  const ink = coin ? COIN_INK[g] : INK[tier];
  return new THREE.MeshStandardMaterial({
    color: label ? '#ffffff' : color,
    map: label ? faceTexture(label, color, ink) : null,
    roughness: look.roughness,
    metalness: tier === 0 ? Math.max(look.metalness, 0.5) : look.metalness,
    emissive: new THREE.Color(color),
    emissiveIntensity: look.emissive,
    flatShading: tier === 1 || isPoly(tier),
  });
}

/** d6 material order is +x, -x, +y, -y, +z, -z. Opposite faces add up to 7. */
const D6_FACES = [1, 6, 2, 5, 3, 4];
const D6_NORMALS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

function materialFor(tier: number, grade: number): THREE.Material | THREE.Material[] {
  const key = `${tier}:${grade}`;
  let m = materialCache.get(key);
  if (m) return m;
  if (tier === 0) {
    // Cylinder groups: side, top cap (heads), bottom cap (tails = 0).
    m = [standard(tier, grade), standard(tier, grade, COIN_HEADS[grade < 0 ? 2 : grade]), standard(tier, grade, '0')];
  } else if (tier === 2) {
    m = D6_FACES.map((f) => standard(tier, grade, String(f)));
  } else {
    m = standard(tier, grade);
  }
  materialCache.set(key, m);
  return m;
}

const UP = new THREE.Vector3(0, 1, 0);
/** Corner directions of the tetrahedron; the corner for the rolled face points up. */
const TETRA_CORNERS = [
  new THREE.Vector3(1, 1, 1).normalize(),
  new THREE.Vector3(-1, -1, 1).normalize(),
  new THREE.Vector3(-1, 1, -1).normalize(),
  new THREE.Vector3(1, -1, -1).normalize(),
];

/** The rotation that shows `face` on top (the d4 rests on a face with one corner up). */
function restingRotation(tier: number, face: number): THREE.Quaternion {
  const q = new THREE.Quaternion();
  if (tier === 0) {
    if (face === 0) q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else if (tier === 1) {
    q.setFromUnitVectors(TETRA_CORNERS[(face - 1) % 4], UP);
  } else {
    q.setFromUnitVectors(D6_NORMALS[D6_FACES.indexOf(face)], UP);
  }
  const yaw = new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * Math.PI * 2);
  return yaw.multiply(q);
}

/** Local direction that points up when `face` is the rolled result. */
export function upDirFor(tier: number, face: number): THREE.Vector3 {
  if (tier >= 3) return UP.clone(); // polyhedral dice relabel their decals instead
  if (tier === 0) return new THREE.Vector3(0, face === 0 ? -1 : 1, 0);
  if (tier === 1) return TETRA_CORNERS[(face - 1) % 4].clone();
  const i = D6_FACES.indexOf(face);
  return i >= 0 ? D6_NORMALS[i].clone() : UP.clone();
}

/** Every local direction that can end up pointing up after a roll. */
export function allUpDirs(tier: number): THREE.Vector3[] {
  if (tier === 0) return [new THREE.Vector3(0, -1, 0), UP.clone()];
  if (tier === 1) return TETRA_CORNERS.map((c) => c.clone());
  if (tier === 2) return D6_NORMALS.map((n) => n.clone());
  if (isPoly(tier)) return polyShape(tier).normals.map((n) => n.clone());
  return []; // a ball has no faces
}

const symmetryCache = new Map<number, THREE.Quaternion[]>();

/** The rotations that map the die's shape onto itself (used to relabel faces without a visible jump). */
export function symmetryGroup(tier: number): THREE.Quaternion[] {
  const kind = tier;
  if (kind > 2) return [new THREE.Quaternion()];
  const cached = symmetryCache.get(kind);
  if (cached) return cached;
  const axis = (x: number, y: number, z: number, a: number) =>
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z).normalize(), a);
  const gens =
    kind === 0
      ? [axis(1, 0, 0, Math.PI)]
      : kind === 1
        ? [axis(1, 1, 1, (2 * Math.PI) / 3), axis(1, 0, 0, Math.PI)]
        : [axis(1, 0, 0, Math.PI / 2), axis(0, 1, 0, Math.PI / 2)];
  const group: THREE.Quaternion[] = [new THREE.Quaternion()];
  const same = (a: THREE.Quaternion, b: THREE.Quaternion) => Math.abs(a.dot(b)) > 0.999;
  for (let i = 0; i < group.length; i++) {
    for (const g of gens) {
      const q = g.clone().multiply(group[i]);
      if (!group.some((h) => same(h, q))) group.push(q);
    }
  }
  symmetryCache.set(kind, group);
  return group;
}

/** Height of the die's centre when it rests on the table. */
function restHeight(tier: number, scale: number): number {
  if (tier === 0) return 0.06 * scale;
  if (tier === 1) return 0.62 * scale * (1 / 3);
  if (tier === 2) return 0.4 * scale;
  if (isPoly(tier)) return polyShape(tier).inradius * scale;
  return BALL_RADIUS * scale;
}

export class DieVisual {
  readonly mesh: THREE.Mesh;
  readonly tier: number;
  readonly grade: number;
  private home: THREE.Vector3;
  readonly scale: number;
  /** True while the physics table moves this die instead of the scripted tumble. */
  physical = false;
  /** Shape symmetry applied on top of the physics pose so the decided face shows on top. */
  correction = new THREE.Quaternion();
  private animStart = 0;
  private animDuration = 0;
  private endQuat = new THREE.Quaternion();
  private spinAxis = new THREE.Vector3(1, 0, 0);
  private spins = 0;
  private hop = 0;
  /** Called once when the die lands. */
  private onLand: (() => void) | null = null;

  /** Polyhedral dice: the value printed on each face, and its decal. */
  private faceValues: number[] = [];
  private decals: THREE.Mesh[] = [];

  constructor(tier: number, grade: number, home: THREE.Vector3, scale = DIE_SCALE) {
    this.tier = tier;
    this.grade = grade;
    this.scale = scale;
    this.home = home.clone();
    this.mesh = new THREE.Mesh(geometryFor(tier), materialFor(tier, grade));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.scale.setScalar(scale);
    if (isPoly(tier)) {
      const shape = polyShape(tier);
      this.faceValues = [...DICE[tier].faces];
      const size = shape.faceInradius * (tier === 4 ? 1.9 : 1.6);
      shape.normals.forEach((n, i) => {
        const d = new THREE.Mesh(decalGeometry, decalMaterial(tier, grade, this.faceValues[i]));
        const x = new THREE.Vector3().crossVectors(shape.ups[i], n);
        d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, shape.ups[i], n));
        d.position.copy(shape.centers[i]).addScaledVector(n, 0.004);
        // Kite faces: nudge the number towards the wide part of the kite.
        if (tier === 4) d.position.addScaledVector(shape.ups[i], -size * 0.12);
        d.scale.setScalar(size);
        this.decals.push(d);
        this.mesh.add(d);
      });
    } else if (isBall(tier)) {
      const d = new THREE.Mesh(decalGeometry, decalMaterial(tier, grade, 100));
      d.scale.setScalar(0.44);
      this.decals.push(d);
      this.mesh.add(d);
      this.faceValues = [100];
    }
    this.mesh.quaternion.copy(this.restQuat(DICE[tier].faces[DICE[tier].faces.length - 1]));
    this.mesh.position.set(home.x, home.y + restHeight(tier, scale), home.z);
  }

  /** Puts the ball's single number at a local direction. */
  private placeBallLabel(localUp: THREE.Vector3, value: number): void {
    const d = this.decals[0];
    d.position.copy(localUp).multiplyScalar(BALL_RADIUS + 0.004);
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localUp);
    d.material = decalMaterial(this.tier, this.grade, value);
    this.faceValues[0] = value;
  }

  /** A resting orientation that shows `face` on top. */
  private restQuat(face: number): THREE.Quaternion {
    if (isPoly(this.tier)) {
      const n = polyShape(this.tier).normals[Math.max(0, this.faceValues.indexOf(face))];
      const q = new THREE.Quaternion().setFromUnitVectors(n, UP);
      return new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * Math.PI * 2).multiply(q);
    }
    if (isBall(this.tier)) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      this.placeBallLabel(UP.clone().applyQuaternion(q.clone().invert()), face);
      return q;
    }
    return restingRotation(this.tier, face);
  }

  /**
   * Physics mode, polyhedral dice and the ball: swaps printed numbers so that
   * the face that ends up on top (for the final pose `q`) shows `face`.
   */
  relabelForLanding(q: THREE.Quaternion, face: number): void {
    const localUp = UP.clone().applyQuaternion(q.clone().invert());
    if (isBall(this.tier)) {
      this.placeBallLabel(localUp, face);
      return;
    }
    if (!isPoly(this.tier)) return;
    const normals = polyShape(this.tier).normals;
    let landed = 0;
    normals.forEach((n, i) => {
      if (n.dot(localUp) > normals[landed].dot(localUp)) landed = i;
    });
    const k = this.faceValues.indexOf(face);
    if (k < 0 || k === landed) return;
    [this.faceValues[landed], this.faceValues[k]] = [this.faceValues[k], this.faceValues[landed]];
    this.decals[landed].material = decalMaterial(this.tier, this.grade, this.faceValues[landed]);
    this.decals[k].material = decalMaterial(this.tier, this.grade, this.faceValues[k]);
  }

  /** Whether this die shows its result by relabelling (true) or by a shape symmetry (false). */
  get relabels(): boolean {
    return this.tier >= 3;
  }

  /** World position just above the die, for floating payout numbers. */
  labelPosition(): THREE.Vector3 {
    if (this.physical) return this.mesh.position.clone().add(new THREE.Vector3(0, 0.7 * this.scale, 0));
    return new THREE.Vector3(this.home.x, this.home.y + restHeight(this.tier, this.scale) + 0.7 * this.scale, this.home.z);
  }

  roll(face: number, now: number, duration: number, onLand?: () => void, hopScale = 1): void {
    this.animStart = now;
    this.animDuration = Math.max(0.15, duration);
    this.endQuat = this.restQuat(face);
    this.spinAxis.set(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize();
    this.spins = (1.5 + Math.random() * 1.5) * Math.max(0.5, hopScale);
    this.hop = (0.9 + Math.random() * 0.6) * this.scale * hopScale;
    this.onLand = onLand ?? null;
  }

  update(now: number): void {
    if (this.animDuration === 0 || this.physical) return;
    const t = Math.min(1, (now - this.animStart) / this.animDuration);
    const ease = 1 - (1 - t) ** 3;
    // Rotation: tumble around a random axis that unwinds onto the resting face.
    const spin = new THREE.Quaternion().setFromAxisAngle(this.spinAxis, (1 - ease) * this.spins * Math.PI * 2);
    this.mesh.quaternion.copy(this.endQuat).multiply(spin);
    // Height: one big hop, then a small bounce.
    const rest = this.home.y + restHeight(this.tier, this.scale);
    const y = t < 0.7 ? Math.sin((t / 0.7) * Math.PI) * this.hop : Math.sin(((t - 0.7) / 0.3) * Math.PI) * this.hop * 0.18;
    this.mesh.position.y = rest + y;
    if (t >= 1) {
      this.animDuration = 0;
      const cb = this.onLand;
      this.onLand = null;
      cb?.();
    }
  }
}

/** A die that tumbles forever, used by the stress test. */
export class StressDie {
  readonly mesh: THREE.Mesh;
  private phase = Math.random() * 10;
  private axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  private baseY = 0.4;

  constructor(position: THREE.Vector3) {
    this.mesh = new THREE.Mesh(geometryFor(2), materialFor(2, Math.floor(Math.random() * 3)));
    this.mesh.castShadow = true;
    this.mesh.position.copy(position);
    this.mesh.scale.setScalar(0.55);
    this.baseY = 0.4 * 0.55;
  }

  update(now: number): void {
    const t = now + this.phase;
    this.mesh.quaternion.setFromAxisAngle(this.axis, t * 4);
    this.mesh.position.y = this.baseY + Math.abs(Math.sin(t * 3)) * 0.8;
  }
}
