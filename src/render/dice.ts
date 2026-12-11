import * as THREE from 'three';
import { COIN_START_GRADE, DICE } from '../core/data';
import { BALL_RADIUS, isBall, isPoly, polyShape } from './shapes';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Dice meshes. The game logic decides each result first; the mesh is then
// animated so that the chosen face ends up on top.

const GRADE_LOOK = [
  { roughness: 0.62, metalness: 0.0, emissive: 0.0, clearcoat: 0 }, // Rough: soft matte, like wood or bone
  { roughness: 0.36, metalness: 0.05, emissive: 0.0, clearcoat: 0.5 }, // Polished: a glossy lacquer
  // Flawless: gleaming, with a soft inner glow. Not a mirror: a mirror-bright
  // glint on a flat top face hides the number you just rolled.
  { roughness: 0.22, metalness: 0.15, emissive: 0.22, clearcoat: 0.7 },
];

/** Body and number colours of every die type. */
const DIE_LOOK: Record<string, { color: string; ink: string }> = {
  coin: { color: '#e2b23c', ink: '#5b3b06' },
  d4: { color: '#d9774a', ink: '#4a1c0a' },
  d6: { color: '#f3ead8', ink: '#3a2a1a' },
  d8: { color: '#4f93c9', ink: '#ffffff' },
  d10: { color: '#9270cc', ink: '#ffffff' },
  d12: { color: '#56a872', ink: '#ffffff' },
  d16: { color: '#d67fa6', ink: '#ffffff' },
  d20: { color: '#cc4f55', ink: '#ffffff' },
  d24: { color: '#3d4f9e', ink: '#ffffff' },
  d30: { color: '#e3a93b', ink: '#3a2408' },
  d60: { color: '#33313b', ink: '#f2c95c' },
  d100: { color: '#2e6e73', ink: '#f2c95c' },
};
/**
 * A look that replaces a die type's own colours: the themed dice from mystery bags.
 * A chaser adds a shifting, oil-on-water shimmer.
 */
export interface DieSkin {
  id: string;
  color: string;
  ink: string;
  roughness: number;
  metalness: number;
  glow: number;
  opacity: number;
  chase: boolean;
}

const colorOf = (tier: number) => DIE_LOOK[DICE[tier].id].color;
const inkOf = (tier: number) => DIE_LOOK[DICE[tier].id].ink;
/** Every die on the table is drawn at this size, hand die included. */
export const DIE_SCALE = 0.8;
/** Fantasy coins: Goblin groat, Pixie penny, Dwarf nugget, Wizard moon, Dragon scale. Grade -1 is the Dwarf nugget. */
const COIN_COLORS = ['#7fa650', '#e7a8d8', '#b88a4a', '#9fb6ff', '#d9503a'];
const COIN_INK = ['#1f2e12', '#5a1f4b', '#3a2509', '#1c2a6b', '#ffe0b0'];
/** What is stamped on the heads side: an emblem with the value under it. */
const COIN_GLYPH = ['\u2620', '\u2726', '\u2692', '\u263E', '\u2694'];
let COIN_HEADS = ['.1', '.3', '1', '3', '9'];

/** Run mode prints the Mult a heads coin adds instead of the idle payout. Call before making coins. */
export function setCoinHeadsLabels(labels: string[]): void {
  COIN_HEADS = [...labels];
  for (const key of [...materialCache.keys()]) if (key.startsWith('0:')) materialCache.delete(key);
}

/** d6 side order is +x, -x, +y, -y, +z, -z. Opposite faces add up to 7. */
const D6_FACES = [1, 6, 2, 5, 3, 4];
const D6_NORMALS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

const UP = new THREE.Vector3(0, 1, 0);
/** Corner directions of the tetrahedron; the corner for the rolled face points up. */
const TETRA_CORNERS = [
  new THREE.Vector3(1, 1, 1).normalize(),
  new THREE.Vector3(-1, -1, 1).normalize(),
  new THREE.Vector3(-1, 1, -1).normalize(),
  new THREE.Vector3(1, -1, -1).normalize(),
];

/**
 * The three corners of each d4 face (face f lies opposite corner f), listed
 * anticlockwise seen from outside so the numbers are not mirrored.
 */
const D4_FACE_CORNERS: number[][] = [0, 1, 2, 3].map((f) => {
  const [a, b, c] = [0, 1, 2, 3].filter((i) => i !== f);
  const n = new THREE.Vector3().subVectors(TETRA_CORNERS[b], TETRA_CORNERS[a]).cross(new THREE.Vector3().subVectors(TETRA_CORNERS[c], TETRA_CORNERS[a]));
  return n.dot(TETRA_CORNERS[f]) < 0 ? [a, b, c] : [a, c, b];
});

const textureCache = new Map<string, THREE.CanvasTexture>();

/** Lightens (amount > 0) or darkens (amount < 0) a hex color. */
function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  if (amount < 0) c.multiplyScalar(1 + amount);
  else c.lerp(new THREE.Color('#ffffff'), amount);
  return `#${c.getHexString()}`;
}

/** Brightness of a hex color, 0 to 1. */
function luminance(hex: string): number {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Where the pips sit on a d6 face (in a 3 by 3 grid). */
const PIPS: Record<string, [number, number][]> = {
  '1': [[1, 1]],
  '2': [[0, 0], [2, 2]],
  '3': [[0, 0], [1, 1], [2, 2]],
  '4': [[0, 0], [2, 0], [0, 2], [2, 2]],
  '5': [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  '6': [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

function faceTexture(label: string, bg: string, ink: string, pips = false): THREE.CanvasTexture {
  const key = `${label}|${bg}|${ink}|${pips}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  // A faint sheen towards the top of each face.
  const sheen = ctx.createLinearGradient(0, 0, 256, 256);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 256);
  if (pips) {
    // Carved pips: a dark dot with a lighter lip below it.
    for (const [gx, gy] of PIPS[label] ?? []) {
      const x = 64 + gx * 64;
      const y = 64 + gy * 64;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(x, y + 3, 21, 0, Math.PI * 2);
      ctx.fill();
      const dot = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, 20);
      dot.addColorStop(0, ink);
      dot.addColorStop(1, shade(ink, -0.25));
      ctx.fillStyle = dot;
      ctx.beginPath();
      ctx.arc(x, y, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textureCache.set(key, tex);
    return tex;
  }
  ctx.fillStyle = ink;
  ctx.font = 'bold 168px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 140);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

/**
 * All six d6 faces on one sheet (3 across, 2 up), so a d6 is drawn in one go
 * instead of six. Cell i holds the face for box side i (+x, -x, +y, -y, +z, -z).
 */
function d6Texture(bg: string, ink: string): THREE.CanvasTexture {
  const key = `d6|${bg}|${ink}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  D6_FACES.forEach((f, i) => {
    const face = faceTexture(String(f), bg, ink, true).image as HTMLCanvasElement;
    ctx.drawImage(face, (i % 3) * 256, (1 - Math.floor(i / 3)) * 256);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

/** Where a d4 face sits inside its quarter of the sheet: top corner, bottom left, bottom right. */
const D4_UV: [number, number][] = [[0.5, 0.902], [0.06, 0.14], [0.94, 0.14]];

/**
 * All four d4 faces on one sheet (2 by 2). Like a classic d4, each face shows
 * every corner's value next to that corner, so the corner pointing up reads the
 * same number on all three faces you can see.
 */
function d4Texture(bg: string, ink: string): THREE.CanvasTexture {
  const key = `d4|${bg}|${ink}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S * 2, S * 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 60px Georgia, serif';
  for (let f = 0; f < 4; f++) {
    const ox = (f % 2) * S;
    const oy = (1 - Math.floor(f / 2)) * S;
    // Canvas points of the three corners (the sheet's v runs upwards).
    const pts = D4_UV.map(([u, v]) => [ox + u * S, oy + (1 - v) * S]);
    const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
    const cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    // A soft light from the top corner and a darker edge, so faces read as cut stone.
    const sheen = ctx.createLinearGradient(ox, oy, ox + S, oy + S);
    sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(ox, oy, S, S);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.closePath();
    ctx.stroke();
    D4_FACE_CORNERS[f].forEach((corner, k) => {
      const dx = pts[k][0] - cx;
      const dy = pts[k][1] - cy;
      ctx.save();
      ctx.translate(cx + dx * 0.5, cy + dy * 0.5);
      ctx.rotate(Math.atan2(dx, -dy));
      ctx.fillStyle = ink;
      ctx.fillText(String(corner + 1), 0, 2);
      ctx.restore();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

/**
 * How a flat-faced die is laid out on its sheet of numbers. Every face is cut
 * from one cell of the sheet, so a die is one mesh and one draw, however many
 * faces it has. Swapping the number on a face only moves that face to another cell.
 */
interface PolyLayout {
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
  /** Each corner's place inside a cell, measured from the cell's centre, in cells. */
  local: Float32Array;
  /** First corner and corner count of every face. */
  faceStart: number[];
  faceCount: number[];
  cols: number;
  rows: number;
  /** Table units across one cell. */
  span: number;
  sphere: THREE.Sphere;
}

const layouts = new Map<number, PolyLayout>();

function polyLayout(tier: number): PolyLayout {
  const cached = layouts.get(tier);
  if (cached) return cached;
  const shape = polyShape(tier);
  const n = shape.faces.length;
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  let extent = 0;
  shape.faces.forEach((f, i) => f.forEach((v) => (extent = Math.max(extent, shape.vertices[v].distanceTo(shape.centers[i])))));
  const span = (extent * 2) / 0.94;
  const pos: number[] = [];
  const nor: number[] = [];
  const local: number[] = [];
  const faceStart: number[] = [];
  const faceCount: number[] = [];
  shape.faces.forEach((f, i) => {
    const up = shape.ups[i];
    const n3 = shape.normals[i];
    const right = new THREE.Vector3().crossVectors(up, n3);
    faceStart.push(pos.length / 3);
    for (let k = 1; k < f.length - 1; k++) {
      for (const idx of [f[0], f[k], f[k + 1]]) {
        const p = shape.vertices[idx];
        pos.push(p.x, p.y, p.z);
        nor.push(n3.x, n3.y, n3.z);
        const d = p.clone().sub(shape.centers[i]);
        local.push(d.dot(right) / span, d.dot(up) / span);
      }
    }
    faceCount.push(pos.length / 3 - faceStart[i]);
  });
  const position = new THREE.Float32BufferAttribute(pos, 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', position);
  g.computeBoundingSphere();
  const layout: PolyLayout = {
    position,
    normal: new THREE.Float32BufferAttribute(nor, 3),
    local: new Float32Array(local),
    faceStart,
    faceCount,
    cols,
    rows,
    span,
    sphere: g.boundingSphere!.clone(),
  };
  layouts.set(tier, layout);
  return layout;
}

/** The sheet of numbers for a flat-faced die: one cell per face value, in the die's colour. 6 and 9 get an underline. */
function polySheet(tier: number, skin?: DieSkin): THREE.CanvasTexture {
  const key = `sheet|${DICE[tier].id}|${skin?.id ?? ''}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const layout = polyLayout(tier);
  const values = DICE[tier].faces;
  const cell = values.length <= 16 ? 256 : 128;
  const c = document.createElement('canvas');
  c.width = layout.cols * cell;
  c.height = layout.rows * cell;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = skin?.color ?? colorOf(tier);
  ctx.fillRect(0, 0, c.width, c.height);
  // The number is as big as a face allows; kite faces (d10) carry it nearer their wide end.
  const size = polyShape(tier).faceInradius * (DICE[tier].id === 'd10' ? 1.9 : 1.6) * (cell / layout.span);
  const shift = DICE[tier].id === 'd10' ? size * 0.12 : 0;
  ctx.fillStyle = skin?.ink ?? inkOf(tier);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  values.forEach((value, k) => {
    const label = String(value);
    const x = ((k % layout.cols) + 0.5) * cell;
    const y = c.height - (Math.floor(k / layout.cols) + 0.5) * cell + shift;
    ctx.font = `bold ${(label.length > 1 ? 0.52 : 0.66) * size}px Georgia, serif`;
    ctx.fillText(label, x, y + size * 0.016);
    if (label === '6' || label === '9') ctx.fillRect(x - size * 0.16, y + size * 0.31, size * 0.32, size * 0.06);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

/** A number on a clear background, for the single label on the round d100. 6 and 9 get an underline. */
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
    map: labelTexture(String(value), inkOf(tier)),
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

/** A tetrahedron whose faces each map to a quarter of the d4 sheet. */
function d4Geometry(): THREE.BufferGeometry {
  const R = 0.62;
  const pos: number[] = [];
  const uv: number[] = [];
  D4_FACE_CORNERS.forEach((corners, f) => {
    corners.forEach((corner, k) => {
      const p = TETRA_CORNERS[corner];
      pos.push(p.x * R, p.y * R, p.z * R);
      uv.push((f % 2 + D4_UV[k][0]) / 2, (Math.floor(f / 2) + D4_UV[k][1]) / 2);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** A rounded cube whose six sides map to the six cells of the d6 sheet. */
function d6Geometry(): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new RoundedBoxGeometry(0.8, 0.8, 0.8, 4, 0.1);
  if (g.index) g = g.toNonIndexed();
  const uv = g.getAttribute('uv');
  for (const grp of g.groups) {
    const i = grp.materialIndex ?? 0;
    for (let k = grp.start; k < grp.start + grp.count; k++) {
      uv.setXY(k, (i % 3 + uv.getX(k)) / 3, (Math.floor(i / 3) + uv.getY(k)) / 2);
    }
  }
  g.clearGroups();
  return g;
}

/** A coin with a milled edge: 96 ridges cut into the rim, so they show against the light as it spins. */
function milledCoinGeometry(): THREE.BufferGeometry {
  const segments = 192;
  const radius = 0.5;
  const depth = 0.02;
  const cyl = new THREE.CylinderGeometry(radius, radius, 0.12, segments);
  const pos = cyl.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Only the outer ring of the sides and of both faces gets the ridges; the middle of a face stays flat.
    if (Math.hypot(x, z) < radius - 0.001) continue;
    const step = Math.round(((Math.atan2(x, z) + Math.PI) / (Math.PI * 2)) * segments);
    const r = radius - (step % 2 === 0 ? 0 : depth);
    const a = Math.atan2(x, z);
    pos.setXYZ(i, Math.sin(a) * r, pos.getY(i), Math.cos(a) * r);
  }
  // Flat shading, so each ridge flank catches the light on its own.
  const flat = cyl.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

function geometryFor(tier: number): THREE.BufferGeometry {
  let g = geometryCache.get(tier);
  if (g) return g;
  if (tier === 0) g = milledCoinGeometry();
  else if (tier === 1) g = d4Geometry();
  else if (tier === 2) g = d6Geometry();
  else if (isPoly(tier)) g = polyShape(tier).geometry;
  else g = new THREE.SphereGeometry(BALL_RADIUS, 32, 20);
  geometryCache.set(tier, g);
  return g;
}

function standard(tier: number, grade: number, label?: string, sheet?: THREE.Texture): THREE.MeshPhysicalMaterial {
  const coin = tier === 0;
  const look = coin ? GRADE_LOOK[1] : GRADE_LOOK[Math.max(0, grade)];
  const g = grade < 0 ? COIN_START_GRADE : grade;
  const color = coin ? COIN_COLORS[g] : colorOf(tier);
  const ink = coin ? COIN_INK[g] : inkOf(tier);
  return new THREE.MeshPhysicalMaterial({
    color: label || sheet ? '#ffffff' : color,
    map: sheet ?? (label ? faceTexture(label, color, ink) : null),
    roughness: coin ? 0.32 : look.roughness,
    metalness: coin ? 0.75 : look.metalness,
    clearcoat: coin ? 0.4 : look.clearcoat,
    clearcoatRoughness: 0.32,
    emissive: new THREE.Color(color),
    // Pale dice already sit near white, so they glow less or the bloom washes them out.
    emissiveIntensity: look.emissive * (1 - 0.8 * luminance(color)),
    flatShading: tier === 1 || isPoly(tier),
  });
}

/** The material of a themed die: its theme's colours and finish on the die type's usual shape. */
function skinned(tier: number, skin: DieSkin): THREE.MeshPhysicalMaterial {
  const sheet = tier === 2 ? d6Texture(skin.color, skin.ink) : polySheet(tier, skin);
  const glow = skin.glow * (1 - 0.6 * luminance(skin.color));
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: sheet,
    roughness: skin.roughness,
    metalness: skin.metalness,
    clearcoat: skin.roughness < 0.3 ? 0.6 : 0.15,
    clearcoatRoughness: 0.3,
    // The glow follows the sheet, so the numbers stay dark and readable.
    emissive: new THREE.Color(skin.chase ? '#ffffff' : skin.color),
    emissiveMap: sheet,
    emissiveIntensity: skin.chase ? Math.max(0.3, glow) : glow,
    transparent: skin.opacity < 1,
    opacity: skin.opacity,
    flatShading: isPoly(tier),
    iridescence: skin.chase ? 1 : 0,
    iridescenceIOR: 1.7,
    iridescenceThicknessRange: [180, 620],
  });
}

const tone = (color: string, amount: number) => new THREE.Color(color).offsetHSL(0, 0, amount).getStyle();

/** Fits a coin's label inside the field. */
function fitLabel(ctx: CanvasRenderingContext2D, label: string, widest: number, start: number): number {
  let size = start;
  ctx.font = `bold ${size}px Georgia, serif`;
  while (ctx.measureText(label).width > widest && size > 28) {
    size -= 6;
    ctx.font = `bold ${size}px Georgia, serif`;
  }
  return size;
}

/**
 * One face of a real-looking coin: a raised rim, a ring of beads, a recessed field and an embossed
 * label. The picture is paired with a bump map, so the relief catches the light as the coin tumbles.
 */
function coinFace(label: string, color: string, ink: string, sub = ''): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = `coinface|${label}|${sub}|${color}|${ink}`;
  const cached = coinFaceCache.get(key);
  if (cached) return cached;
  const S = 256;
  const C = S / 2;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return c;
  };
  const art = make();
  const a = art.getContext('2d')!;
  const hi = make();
  const h = hi.getContext('2d')!;

  // Base metal: lighter in the middle, darker towards the edge.
  const base = a.createRadialGradient(C - 30, C - 40, 10, C, C, C);
  base.addColorStop(0, tone(color, 0.12));
  base.addColorStop(0.7, color);
  base.addColorStop(1, tone(color, -0.14));
  a.fillStyle = base;
  a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);

  // Raised rim with a groove just inside it.
  a.lineWidth = 16;
  a.strokeStyle = tone(color, 0.1);
  a.beginPath();
  a.arc(C, C, 116, 0, Math.PI * 2);
  a.stroke();
  a.lineWidth = 3;
  a.strokeStyle = tone(color, -0.22);
  a.beginPath();
  a.arc(C, C, 106, 0, Math.PI * 2);
  a.stroke();
  h.lineWidth = 16;
  h.strokeStyle = '#ffffff';
  h.beginPath();
  h.arc(C, C, 116, 0, Math.PI * 2);
  h.stroke();

  // Recessed field inside the beads.
  a.fillStyle = 'rgba(0,0,0,0.07)';
  a.beginPath();
  a.arc(C, C, 90, 0, Math.PI * 2);
  a.fill();
  h.fillStyle = '#6a6a6a';
  h.beginPath();
  h.arc(C, C, 90, 0, Math.PI * 2);
  h.fill();

  // A ring of beads.
  for (let i = 0; i < 40; i++) {
    const ang = (i / 40) * Math.PI * 2;
    const x = C + Math.cos(ang) * 98;
    const y = C + Math.sin(ang) * 98;
    a.fillStyle = tone(color, 0.14);
    a.beginPath();
    a.arc(x, y, 3.6, 0, Math.PI * 2);
    a.fill();
    h.fillStyle = '#ffffff';
    h.beginPath();
    h.arc(x, y, 3.6, 0, Math.PI * 2);
    h.fill();
  }

  // Two small laurel sprigs under the label.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const ang = Math.PI / 2 + side * (0.35 + i * 0.2);
      const x = C + Math.cos(ang) * 74;
      const y = C + Math.sin(ang) * 74;
      for (const ctx of [a, h]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang + (side * Math.PI) / 2 + 0.5 * side);
        ctx.fillStyle = ctx === a ? tone(color, 0.1) : '#d8d8d8';
        ctx.beginPath();
        ctx.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // The label, embossed: a dark edge below and a light edge above it.
  a.textAlign = 'center';
  a.textBaseline = 'middle';
  h.textAlign = 'center';
  h.textBaseline = 'middle';
  const size = fitLabel(a, label, 130, sub ? 92 : 116);
  const ly = sub ? C - 18 : C - 4;
  h.font = `bold ${size}px Georgia, serif`;
  a.fillStyle = 'rgba(0,0,0,0.38)';
  a.fillText(label, C + 3, ly + 3);
  a.fillStyle = 'rgba(255,255,255,0.5)';
  a.fillText(label, C - 2, ly - 2);
  a.fillStyle = ink;
  a.fillText(label, C, ly);
  h.fillStyle = '#ffffff';
  h.fillText(label, C, ly);
  if (sub) {
    // The value, small, under the emblem.
    a.font = h.font = 'bold 34px Georgia, serif';
    a.fillStyle = 'rgba(0,0,0,0.38)';
    a.fillText(sub, C + 2, C + 44 + 2);
    a.fillStyle = ink;
    a.fillText(sub, C, C + 44);
    h.fillStyle = '#ffffff';
    h.fillText(sub, C, C + 44);
  }

  // A little wear: faint scratches.
  a.strokeStyle = 'rgba(255,255,255,0.08)';
  a.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    a.beginPath();
    const x = 30 + ((i * 53) % 190);
    const y = 30 + ((i * 97) % 190);
    a.moveTo(x, y);
    a.lineTo(x + 26, y - 14 + (i % 5) * 6);
    a.stroke();
  }

  const map = new THREE.CanvasTexture(art);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bump = new THREE.CanvasTexture(hi);
  bump.anisotropy = 4;
  const out = { map, bump };
  coinFaceCache.set(key, out);
  return out;
}
const coinFaceCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

/** The edge of a coin is plain metal: its milled ridges are real geometry (see milledCoinGeometry). */
function coinEdge(color: string): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = `coinedge|${color}`;
  const cached = coinFaceCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const x = c.getContext('2d')!;
  x.fillStyle = tone(color, -0.03);
  x.fillRect(0, 0, 8, 8);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const hc = document.createElement('canvas');
  hc.width = hc.height = 8;
  const h = hc.getContext('2d')!;
  h.fillStyle = '#808080';
  h.fillRect(0, 0, 8, 8);
  const bump = new THREE.CanvasTexture(hc);
  const out = { map, bump };
  coinFaceCache.set(key, out);
  return out;
}

/** A coin: milled edge, heads and tails faces. `heads` and `tails` are what is stamped on each side. */
function coinMaterials(color: string, ink: string, heads: string, tails: string, headsSub = ''): THREE.MeshPhysicalMaterial[] {
  const make = (tex: { map: THREE.Texture; bump: THREE.Texture }, strength: number) =>
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: tex.map,
      bumpMap: tex.bump,
      bumpScale: strength,
      roughness: 0.3,
      metalness: 0.8,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
      emissive: new THREE.Color(color),
      emissiveIntensity: 0.05,
    });
  return [make(coinEdge(color), 0), make(coinFace(heads, color, ink, headsSub), 3), make(coinFace(tails, color, ink), 3)];
}

function materialFor(tier: number, grade: number, skin?: DieSkin): THREE.Material | THREE.Material[] {
  const key = skin ? `${tier}:skin:${skin.id}:${skin.chase}` : `${tier}:${grade}`;
  let m = materialCache.get(key);
  if (m) return m;
  if (skin && (tier === 2 || isPoly(tier))) {
    m = skinned(tier, skin);
    materialCache.set(key, m);
    return m;
  }
  if (tier === 0) {
    // Cylinder groups: side, top cap (heads), bottom cap (tails = 0).
    const g = grade < 0 ? COIN_START_GRADE : grade;
    m = coinMaterials(COIN_COLORS[g], COIN_INK[g], COIN_GLYPH[g], '0', COIN_HEADS[g]);
  } else if (tier === 1) {
    m = standard(tier, grade, undefined, d4Texture(colorOf(tier), inkOf(tier)));
  } else if (tier === 2) {
    m = standard(tier, grade, undefined, d6Texture(colorOf(tier), inkOf(tier)));
  } else if (isPoly(tier)) {
    m = standard(tier, grade, undefined, polySheet(tier));
  } else {
    m = standard(tier, grade);
  }
  materialCache.set(key, m);
  return m;
}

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

  /** Flat-faced dice: the value printed on each face. The round d100 has one value on one label. */
  private faceValues: number[] = [];
  private decals: THREE.Mesh[] = [];
  private uv: THREE.BufferAttribute | null = null;

  /** Set on themed dice from mystery bags. */
  readonly skin: DieSkin | null;
  private phase = Math.random();

  constructor(tier: number, grade: number, home: THREE.Vector3, scale = DIE_SCALE, skin?: DieSkin) {
    this.tier = tier;
    this.grade = grade;
    this.scale = scale;
    this.skin = skin ?? null;
    this.home = home.clone();
    this.mesh = new THREE.Mesh(isPoly(tier) ? this.ownGeometry() : geometryFor(tier), materialFor(tier, grade, skin));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.scale.setScalar(scale);
    this.mesh.userData.die = this;
    if (isPoly(tier)) {
      // Numbers start in ladder order; landing swaps them as needed.
      this.faceValues.forEach((v, i) => this.paintFace(i, v));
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

  /** A flat-faced die gets its own geometry: the shape is shared, where each face sits on the sheet is its own. */
  private ownGeometry(): THREE.BufferGeometry {
    const layout = polyLayout(this.tier);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', layout.position);
    g.setAttribute('normal', layout.normal);
    this.uv = new THREE.BufferAttribute(new Float32Array(layout.local.length), 2);
    g.setAttribute('uv', this.uv);
    g.boundingSphere = layout.sphere.clone();
    this.faceValues = [...DICE[this.tier].faces];
    return g;
  }

  /** Shows `value` on face `i` by moving that face to the value's cell of the sheet. */
  private paintFace(i: number, value: number): void {
    const layout = polyLayout(this.tier);
    const uv = this.uv!;
    const k = Math.max(0, DICE[this.tier].faces.indexOf(value));
    const cx = (k % layout.cols) + 0.5;
    const cy = Math.floor(k / layout.cols) + 0.5;
    for (let j = layout.faceStart[i]; j < layout.faceStart[i] + layout.faceCount[i]; j++) {
      uv.setXY(j, (cx + layout.local[j * 2]) / layout.cols, (cy + layout.local[j * 2 + 1]) / layout.rows);
    }
    uv.needsUpdate = true;
  }

  /** The number this die shows on top right now (for checks and debugging). */
  shownValue(): number {
    const up = UP.clone().applyQuaternion(this.mesh.getWorldQuaternion(new THREE.Quaternion()).invert());
    if (isBall(this.tier)) return this.faceValues[0];
    if (isPoly(this.tier)) {
      const normals = polyShape(this.tier).normals;
      let top = 0;
      normals.forEach((n, i) => {
        if (n.dot(up) > normals[top].dot(up)) top = i;
      });
      return this.faceValues[top];
    }
    if (this.tier === 0) return up.y > 0 ? 1 : 0;
    const dirs = this.tier === 1 ? TETRA_CORNERS : D6_NORMALS;
    let top = 0;
    dirs.forEach((d, i) => {
      if (d.dot(up) > dirs[top].dot(up)) top = i;
    });
    return this.tier === 1 ? top + 1 : D6_FACES[top];
  }

  /** A chaser's glow drifts through the rainbow. Call every frame. */
  shimmer(now: number): void {
    if (!this.skin?.chase) return;
    const m = this.mesh.material as THREE.MeshPhysicalMaterial;
    m.emissive.setHSL((now * 0.11 + this.phase) % 1, 0.9, 0.6);
    m.emissiveIntensity = 0.32 + 0.12 * Math.sin(now * 2.3 + this.phase * 6);
  }

  /** Frees what this die alone holds. Call when it leaves the table for good. */
  dispose(): void {
    if (this.uv) this.mesh.geometry.dispose();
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
    this.paintFace(landed, this.faceValues[landed]);
    this.paintFace(k, this.faceValues[k]);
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
