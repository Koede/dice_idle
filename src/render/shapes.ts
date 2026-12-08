import * as THREE from 'three';

// Face data for the polyhedral dice (d8, d10, d12, d20). Every face is a flat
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

const cache = new Map<number, PolyShape>();

/** Shapes for tiers 3 to 6 (d8, d10, d12, d20). */
export function polyShape(tier: number): PolyShape {
  let s = cache.get(tier);
  if (s) return s;
  if (tier === 3) s = fromThree(new THREE.OctahedronGeometry(0.6));
  else if (tier === 4) s = d10(1);
  else if (tier === 5) s = fromThree(new THREE.DodecahedronGeometry(0.58));
  else s = fromThree(new THREE.IcosahedronGeometry(0.6));
  cache.set(tier, s);
  return s;
}

export const isPoly = (tier: number) => tier >= 3 && tier <= 6;
export const isBall = (tier: number) => tier === 7;
export const BALL_RADIUS = 0.46;
