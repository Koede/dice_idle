import * as THREE from 'three';
import { BAL } from '../core/data';

// The token coin: a chunky brass arcade token with a ridged edge. It flips on its own beside the dice
// each roll and pays Tokens on every flip, by the face it lands on: the number printed on the face.

function face(kind: 'heads' | 'tails'): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const mid = size / 2;
  g.fillStyle = '#d9a93a';
  g.fillRect(0, 0, size, size);
  // Raised rim: two rings.
  g.lineWidth = 12;
  g.strokeStyle = '#f3d27a';
  g.beginPath(); g.arc(mid, mid, 112, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 4;
  g.strokeStyle = '#8a6416';
  g.beginPath(); g.arc(mid, mid, 96, 0, Math.PI * 2); g.stroke();
  // Little dots around the rim, like a stamped token.
  g.fillStyle = '#8a6416';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.beginPath(); g.arc(mid + Math.cos(a) * 82, mid + Math.sin(a) * 82, 3.2, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#6b4a0c';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (kind === 'heads') {
    // A five-point star.
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 26 : 62;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(mid + Math.cos(a) * r, mid + 6 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    // The number it pays, cut out of the star.
    g.fillStyle = '#f6dd8e';
    g.font = 'bold 66px Georgia, serif';
    g.fillText(String(BAL.tokenFaceHeads), mid, mid + 12);
    g.fillStyle = '#6b4a0c';
    g.font = 'bold 22px Georgia, serif';
    g.fillText('TOKENS', mid, 38);
  } else {
    g.font = 'bold 120px Georgia, serif';
    g.fillText(String(BAL.tokenFaceTails), mid, mid + 4);
    g.font = 'bold 20px Georgia, serif';
    g.fillText(BAL.tokenFaceTails === 1 ? 'TOKEN' : 'TOKENS', mid, 222);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class TokenCoin {
  readonly mesh = new THREE.Group();
  private coin: THREE.Mesh;
  private start = -10;
  private length = 1;
  private turns = 4;
  private endHeads = true;
  private onLand?: () => void;
  private landed = true;

  constructor(home: THREE.Vector3) {
    const radius = 0.62;
    const height = 0.1;
    const geometry = new THREE.CylinderGeometry(radius, radius, height, 40, 1);
    const edge = new THREE.MeshStandardMaterial({ color: '#c8982e', roughness: 0.35, metalness: 0.7 });
    // Ridges on the edge: a stripy bump texture.
    const ridges = document.createElement('canvas');
    ridges.width = 128; ridges.height = 4;
    const rg = ridges.getContext('2d')!;
    for (let i = 0; i < 64; i++) { rg.fillStyle = i % 2 ? '#fff' : '#888'; rg.fillRect(i * 2, 0, 2, 4); }
    const bump = new THREE.CanvasTexture(ridges);
    bump.wrapS = THREE.RepeatWrapping;
    edge.bumpMap = bump;
    edge.bumpScale = 2;
    const cap = (kind: 'heads' | 'tails') => new THREE.MeshStandardMaterial({ map: face(kind), roughness: 0.4, metalness: 0.55, emissive: '#3a2606', emissiveIntensity: 0.35 });
    this.coin = new THREE.Mesh(geometry, [edge, cap('heads'), cap('tails')]);
    this.coin.castShadow = true;
    this.mesh.add(this.coin);
    this.mesh.position.copy(home);
    this.mesh.position.y = height / 2 + 0.02;
    this.coin.userData.base = this.mesh.position.y;
  }

  /** Throws the coin; it lands heads (star up) or tails, then runs `done`. */
  flip(heads: boolean, now: number, length: number, done?: () => void): void {
    this.start = now;
    this.length = length;
    this.endHeads = heads;
    this.turns = 3 + Math.floor(Math.random() * 3);
    this.onLand = done;
    this.landed = false;
  }

  update(now: number): void {
    const base = this.coin.userData.base as number;
    const t = (now - this.start) / this.length;
    if (t >= 0 && t < 1) {
      // A high toss with a spin, ending flat.
      const spin = (this.turns * 2 + (this.endHeads ? 0 : 1)) * Math.PI * t;
      this.mesh.position.y = base + Math.sin(t * Math.PI) * 1.6;
      this.coin.rotation.x = spin * (1 - 0.0) ;
      this.coin.rotation.z = Math.sin(t * Math.PI) * 0.25;
    } else if (t >= 1) {
      this.mesh.position.y = base;
      this.coin.rotation.x = (this.endHeads ? 0 : Math.PI);
      this.coin.rotation.z = 0;
      if (!this.landed) {
        this.landed = true;
        this.onLand?.();
      }
    }
  }

  dispose(): void {
    this.mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) {
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        mat.dispose();
      }
    });
  }
}
