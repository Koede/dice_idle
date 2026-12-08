import * as THREE from 'three';
import { BAL, DICE, GRADES } from '../core/data';
import type { Game, RollEvent } from '../core/game';
import { COIN_SCALE, DieVisual, StressDie } from './dice';

export interface LandInfo {
  position: THREE.Vector3;
  payout: number;
  big: boolean;
}

/** The cozy table: a hand die in the middle, the shelf on the left, the pile around it. */
export class TableScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private hand: DieVisual | null = null;
  private shelf: (DieVisual | null)[] = [];
  private pile: DieVisual[] = [];
  private stress: StressDie[] = [];
  private signature = '';
  private clock = new THREE.Clock();
  onLand: (info: LandInfo) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private game: Game) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color('#2a1b14');
    this.scene.fog = new THREE.Fog('#2a1b14', 14, 30);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 8.6, 10);
    this.camera.lookAt(0, 0.2, 0.4);

    this.scene.add(new THREE.HemisphereLight('#ffe9c9', '#3a2418', 0.9));
    const lamp = new THREE.SpotLight('#ffd9a0', 160, 30, Math.PI / 4, 0.6, 1.6);
    lamp.position.set(-2.5, 9, 3);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.radius = 6;
    this.scene.add(lamp, lamp.target);
    const fill = new THREE.PointLight('#ff9a5a', 12, 20);
    fill.position.set(5, 3, -4);
    this.scene.add(fill);

    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 7, 0.5, 64),
      new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.8 }),
    );
    table.position.y = -0.25;
    table.receiveShadow = true;
    this.scene.add(table);
    const felt = new THREE.Mesh(
      new THREE.CylinderGeometry(6.3, 6.3, 0.02, 64),
      new THREE.MeshStandardMaterial({ color: '#35604a', roughness: 1 }),
    );
    felt.position.y = 0.005;
    felt.receiveShadow = true;
    this.scene.add(felt);
    // The side shelf where retired dice sit with their helpers.
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.12, 3.6),
      new THREE.MeshStandardMaterial({ color: '#5a3520', roughness: 0.7 }),
    );
    shelf.position.set(-4.4, 0.06, 0.2);
    shelf.receiveShadow = true;
    shelf.castShadow = true;
    this.scene.add(shelf);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Pull back on narrow screens so the whole table stays in view.
    const pull = Math.max(1, 1.5 / this.camera.aspect);
    this.camera.position.set(0, 8.6 * pull, 10 * pull);
    this.camera.lookAt(0, 0.2, 0.4);
    this.camera.updateProjectionMatrix();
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
      const radius = 2.3 + ring * 1.05;
      const perRing = Math.floor((2 * Math.PI * radius) / 1.15);
      for (let i = 0; i < perRing && slots.length < count; i++) {
        const a = (i / perRing) * Math.PI * 2 + ring * 0.4;
        const x = Math.cos(a) * radius;
        const z = Math.sin(a) * radius * 0.85 + 0.3;
        if (x < -3.3) continue; // keep clear of the shelf
        slots.push(new THREE.Vector3(x, 0, z));
      }
      ring++;
      if (ring > 6) break;
    }
    return slots;
  }

  /** Rebuilds the meshes when the set of owned dice changes. */
  private sync(): void {
    const s = this.game.state;
    const visible: { tier: number; grade: number }[] = [];
    for (let tier = DICE.length - 1; tier >= 0; tier--) {
      for (let grade = GRADES.length - 1; grade >= 0; grade--) {
        for (let i = 0; i < s.pile[tier][grade] && visible.length < BAL.maxVisiblePileDice; i++) {
          visible.push({ tier, grade });
        }
      }
    }
    const signature = `${s.handTier}|${visible.map((v) => `${v.tier}${v.grade}`).join('')}`;
    if (signature === this.signature) return;
    this.signature = signature;

    for (const d of [this.hand, ...this.shelf, ...this.pile]) if (d) this.scene.remove(d.mesh);
    this.hand = new DieVisual(s.handTier, -1, new THREE.Vector3(0, 0, 0.3), 1.5);
    this.scene.add(this.hand.mesh);
    this.shelf = [];
    for (let t = 0; t < s.handTier; t++) {
      const d = new DieVisual(t, -1, new THREE.Vector3(-4.4, 0.12, -0.9 + t * 1.2), 0.9);
      this.shelf.push(d);
      this.scene.add(d.mesh);
    }
    const slots = this.pileSlots(visible.length);
    this.pile = visible
      .slice(0, slots.length)
      .map((v, i) => new DieVisual(v.tier, v.grade, slots[i], v.tier === 0 ? COIN_SCALE[v.grade] : 0.7));
    for (const d of this.pile) this.scene.add(d.mesh);
  }

  /** Starts the tumble animations for a roll the game has already decided. */
  showRoll(e: RollEvent): void {
    this.sync();
    const now = this.clock.getElapsedTime();
    if (e.source === 'shelf') {
      const d = this.shelf[e.shelfTier ?? 0];
      const r = e.pile[0];
      const duration = this.game.rollTime(r.tier) * 0.8;
      d?.roll(r.face, now, duration, () => this.onLand({ position: d.labelPosition(), payout: r.payout, big: false }));
      return;
    }
    const duration = this.game.rollTime(this.game.state.handTier) * 0.8;
    const hand = this.hand;
    if (hand && e.hand) {
      const r = e.hand;
      hand.roll(r.face, now, duration, () => this.onLand({ position: hand.labelPosition(), payout: e.total, big: true }));
    }
    e.pile.forEach((r, i) => {
      const d = this.pile[i];
      if (d && d.tier === r.tier && d.grade === r.grade) d.roll(r.face, now, duration * (0.85 + Math.random() * 0.15));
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
    this.hand?.update(now);
    for (const d of this.shelf) d?.update(now);
    for (const d of this.pile) d.update(now);
    for (const d of this.stress) d.update(now);
    this.renderer.render(this.scene, this.camera);
  }
}
