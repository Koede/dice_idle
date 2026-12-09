import * as THREE from 'three';
import { DICE } from '../core/data';

// Face data for the polyhedral dice (d8 to d60). Every face is a flat
// polygon with an outward normal, used for number decals, resting poses and
// the physics bodies.

export interface PolyShape {
  geometry: THREE.BufferGeometry;
  /** Unique corner points. */
  vertices: THREE.Vector3[];
  /** Corner indices of each face, wound counter-clockwise seen from outside. */
  faces: number[][];
  normals: THREE.Vector3[];
  centers: THREE.Vector3[];
  /** For each face, a direction in the face plane that the number's top points to. */
  ups: THREE.Vector3[];
  /** Radius of the largest circle that fits in a face (for decal size). */
  faceInradius: number;
  /** Distance from the centre to a face plane (resting height). */
  inradius: number;
}

function buildShape(vertices: THREE.Vector3[], faces: number[][], apexUp = false): PolyShape {
  const normals: THREE.Vector3[] = [];
  const centers: THREE.Vector3[] = [];
  const ups: THREE.Vector3[] = [];
  const fixed: number[][] = [];
  for (const f of faces) {
    const c = new THREE.Vector3();
    for (const i of f) c.add(vertices[i]);
    c.divideScalar(f.length);
    const a = vertices[f[0]], b = vertices[f[1]], d = vertices[f[2]];
    let n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
    let face = f;
    if (n.dot(c) < 0) {
      face = [...f].reverse();
      n = n.negate();
    }
    fixed.push(face);
    normals.push(n);
    centers.push(c);
    // The number's top points at the face's farthest corner (the kite tip on a d10).
    let far = vertices[face[0]];
    if (apexUp) for (const i of face) if (vertices[i].distanceTo(c) > far.distanceTo(c)) far = vertices[i];
    ups.push(new THREE.Vector3().subVectors(far, c).projectOnPlane(n).normalize());
  }
  // Inradius of a face: nearest edge to the centre.
  let faceInradius = Infinity;
  fixed.forEach((f, k) => {
    for (let i = 0; i < f.length; i++) {
      const p = vertices[f[i]], q = vertices[f[(i + 1) % f.length]];
      const line = new THREE.Line3(p, q);
      const closest = line.closestPointToPoint(centers[k], true, new THREE.Vector3());
      faceInradius = Math.min(faceInradius, closest.distanceTo(centers[k]));
    }
  });
  const inradius = Math.min(...normals.map((n, k) => n.dot(centers[k])));
  // Triangle-fan geometry with flat normals.
  const pos: number[] = [];
  for (const f of fixed) {
    for (let i = 1; i < f.length - 1; i++) {
      for (const idx of [f[0], f[i], f[i + 1]]) pos.push(vertices[idx].x, vertices[idx].y, vertices[idx].z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.computeVertexNormals();
  return { geometry, vertices, faces: fixed, normals, centers, ups, faceInradius, inradius };
}

/** Groups the triangles of a Three.js polyhedron into flat faces. */
function fromThree(geo: THREE.BufferGeometry): PolyShape {
  const p = geo.getAttribute('position');
  const verts: THREE.Vector3[] = [];
  const index = (v: THREE.Vector3) => {
    const i = verts.findIndex((u) => u.distanceTo(v) < 1e-4);
    if (i >= 0) return i;
    verts.push(v.clone());
    return verts.length - 1;
  };
  const groups: { n: THREE.Vector3; ids: Set<number> }[] = [];
  for (let t = 0; t < p.count; t += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, t);
    const b = new THREE.Vector3().fromBufferAttribute(p, t + 1);
    const c = new THREE.Vector3().fromBufferAttribute(p, t + 2);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    let g = groups.find((x) => x.n.dot(n) > 0.999);
    if (!g) groups.push((g = { n, ids: new Set() }));
    g.ids.add(index(a)).add(index(b)).add(index(c));
  }
  // Order each face's corners around its centre.
  const faces = groups.map(({ n, ids }) => {
    const list = [...ids];
    const c = new THREE.Vector3();
    for (const i of list) c.add(verts[i]);
    c.divideScalar(list.length);
    const u = new THREE.Vector3().subVectors(verts[list[0]], c).normalize();
    const w = new THREE.Vector3().crossVectors(n, u);
    return list.sort((i, j) => {
      const di = new THREE.Vector3().subVectors(verts[i], c);
      const dj = new THREE.Vector3().subVectors(verts[j], c);
      return Math.atan2(di.dot(w), di.dot(u)) - Math.atan2(dj.dot(w), dj.dot(u));
    });
  });
  return buildShape(verts, faces);
}

/** A pentagonal trapezohedron: the classic ten-sided die with kite faces. */
function d10(radius: number): PolyShape {
  const e = 0.1 * radius;
  const c = Math.cos(Math.PI / 5);
  const h = (e * (1 + c)) / (1 - c); // keeps every kite flat
  const v: THREE.Vector3[] = [new THREE.Vector3(0, h, 0), new THREE.Vector3(0, -h, 0)];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    v.push(new THREE.Vector3(Math.cos(a) * radius, e, Math.sin(a) * radius));
  }
  for (let k = 0; k < 5; k++) {
    const a = ((k + 0.5) / 5) * Math.PI * 2;
    v.push(new THREE.Vector3(Math.cos(a) * radius, -e, Math.sin(a) * radius));
  }
  const U = (k: number) => 2 + (k % 5);
  const L = (k: number) => 7 + (k % 5);
  const faces: number[][] = [];
  for (let k = 0; k < 5; k++) faces.push([0, U(k + 1), L(k), U(k)]);
  for (let k = 0; k < 5; k++) faces.push([1, L(k), U(k + 1), L(k + 1)]);
  // Scale so the d10 is about as big as the others.
  const s = 0.62 / Math.max(h, radius);
  return buildShape(v.map((p) => p.multiplyScalar(s)), faces, true);
}

/** A bipyramid: two pyramids base to base. With 8 sides around it is the classic d16. */
function bipyramid(sides: number, radius: number, height: number): PolyShape {
  const v: THREE.Vector3[] = [new THREE.Vector3(0, height, 0), new THREE.Vector3(0, -height, 0)];
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2;
    v.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const R = (k: number) => 2 + (k % sides);
  const faces: number[][] = [];
  for (let k = 0; k < sides; k++) faces.push([0, R(k + 1), R(k)]);
  for (let k = 0; k < sides; k++) faces.push([1, R(k), R(k + 1)]);
  return buildShape(v, faces, true);
}

/** A cube with a low pyramid on every side: 24 triangles, the d24. */
function tetrakisCube(radius: number): PolyShape {
  const v: THREE.Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push(new THREE.Vector3(x, y, z));
  const corner = (x: number, y: number, z: number) => (x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0);
  const faces: number[][] = [];
  const axes: [number, number, number][] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  axes.forEach((axis, a) => {
    for (const sign of [-1, 1]) {
      const apex = v.length;
      v.push(new THREE.Vector3(axis[0], axis[1], axis[2]).multiplyScalar(1.5 * sign));
      // The four corners of this side of the cube, in order around it.
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => {
        const c = [0, 0, 0];
        c[a] = sign;
        c[(a + 1) % 3] = p;
        c[(a + 2) % 3] = q;
        return corner(c[0], c[1], c[2]);
      });
      for (let k = 0; k < 4; k++) faces.push([apex, ring[k], ring[(k + 1) % 4]]);
    }
  });
  const s = radius / Math.sqrt(3);
  return buildShape(v.map((p) => p.multiplyScalar(s)), faces, true);
}

/** The twelve corners and twenty sides of an icosahedron, the scaffold for the d30 and d60. */
function icosa(): { corners: THREE.Vector3[]; sides: number[][] } {
  const phi = (1 + Math.sqrt(5)) / 2;
  const corners: THREE.Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) corners.push(new THREE.Vector3(0, a, b), new THREE.Vector3(a, b, 0), new THREE.Vector3(b, 0, a));
  for (const c of corners) c.normalize();
  const edge = corners[0].distanceTo(corners.reduce((best, c) => (c !== corners[0] && c.distanceTo(corners[0]) < best.distanceTo(corners[0]) ? c : best), corners[1]));
  const near = (i: number, j: number) => Math.abs(corners[i].distanceTo(corners[j]) - edge) < 1e-6;
  const sides: number[][] = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (near(i, j) && near(j, k) && near(i, k)) sides.push([i, j, k]);
  return { corners, sides };
}

/** Thirty diamond faces, one for every edge of an icosahedron: the classic d30. */
function rhombicThirty(radius: number): PolyShape {
  const { corners, sides } = icosa();
  const mids = sides.map((f) => new THREE.Vector3().add(corners[f[0]]).add(corners[f[1]]).add(corners[f[2]]).normalize());
  // Push the side centres out until each diamond is flat: its two diagonals must cross.
  const [i0, j0] = [sides[0][0], sides[0][1]];
  const pair = sides.map((f, n) => (f.includes(i0) && f.includes(j0) ? n : -1)).filter((n) => n >= 0);
  const axis = new THREE.Vector3().addVectors(corners[i0], corners[j0]).normalize();
  const reach = (corners[i0].dot(axis) + corners[j0].dot(axis)) / (mids[pair[0]].dot(axis) + mids[pair[1]].dot(axis));
  const v = [...corners.map((c) => c.clone()), ...mids.map((m) => m.multiplyScalar(reach))];
  const faces: number[][] = [];
  for (let i = 0; i < 12; i++) {
    for (let j = i + 1; j < 12; j++) {
      const both = sides.map((f, n) => (f.includes(i) && f.includes(j) ? n : -1)).filter((n) => n >= 0);
      if (both.length === 2) faces.push([i, 12 + both[0], j, 12 + both[1]]);
    }
  }
  return buildShape(v.map((p) => p.multiplyScalar(radius)), faces, true);
}

/** A dodecahedron with a low pyramid on every side: 60 triangles, the d60. */
function pentakisSixty(radius: number): PolyShape {
  const { corners, sides } = icosa();
  // Each icosahedron corner is the tip of a pyramid; the side centres around it are its base.
  const base = sides.map((f) => new THREE.Vector3().add(corners[f[0]]).add(corners[f[1]]).add(corners[f[2]]).normalize());
  const v = [...corners.map((c) => c.clone().multiplyScalar(0.927)), ...base];
  const faces: number[][] = [];
  corners.forEach((tip, i) => {
    const around = sides.map((f, n) => (f.includes(i) ? n : -1)).filter((n) => n >= 0);
    const u = new THREE.Vector3().subVectors(base[around[0]], tip).projectOnPlane(tip).normalize();
    const w = new THREE.Vector3().crossVectors(tip, u);
    const angle = (n: number) => Math.atan2(base[n].dot(w), base[n].dot(u));
    around.sort((a, b) => angle(a) - angle(b));
    for (let k = 0; k < 5; k++) faces.push([i, 12 + around[k], 12 + around[(k + 1) % 5]]);
  });
  return buildShape(v.map((p) => p.multiplyScalar(radius)), faces, true);
}

const cache = new Map<string, PolyShape>();
const BUILDERS: Record<string, () => PolyShape> = {
  d8: () => fromThree(new THREE.OctahedronGeometry(0.6)),
  d10: () => d10(1),
  d12: () => fromThree(new THREE.DodecahedronGeometry(0.58)),
  d16: () => bipyramid(8, 0.5, 0.64),
  d20: () => fromThree(new THREE.IcosahedronGeometry(0.6)),
  d24: () => tetrakisCube(0.6),
  d30: () => rhombicThirty(0.6),
  d60: () => pentakisSixty(0.6),
};

/** Shapes for the flat-faced dice from the d8 to the d60. */
export function polyShape(tier: number): PolyShape {
  const id = DICE[tier].id;
  let s = cache.get(id);
  if (!s) cache.set(id, (s = BUILDERS[id]()));
  return s;
}

/** Dice whose faces carry printed numbers that can be swapped (the d8 and up, but not the round d100). */
export const isPoly = (tier: number) => DICE[tier].id in BUILDERS;
export const isBall = (tier: number) => DICE[tier].id === 'd100';
export const BALL_RADIUS = 0.46;
