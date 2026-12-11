import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The cozy dice shop around the table: a wooden table with felt, a plank floor,
// a back wall with shelves and a window, a warm hearth glow and drifting dust.
// Everything is drawn in code (canvas textures), so the game needs no image files.

/** Where the shop floor is. The table top is at 0, so people stand with it at their waist. */
export const FLOOR_Y = -1.35;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement, repeat = 1, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/**
 * A cheap matte material for the big surfaces. Glossy things pick up soft room
 * light from the environment map; this adds the same kind of fill as a faint glow.
 */
const AMBIENT = 0.5;
function matte(color: string, map: THREE.Texture | null = null): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    map,
    color,
    emissive: new THREE.Color(color).multiply(new THREE.Color('#fff0dc')),
    emissiveMap: map,
    emissiveIntensity: AMBIENT,
  });
}

/** A small seeded random, so the room looks the same every time. */
function rand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Wood boards with grain running along them. */
function woodTexture(base: string, dark: string, boards: number, seed: number, vertical = false): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const r = rand(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  const bw = 512 / boards;
  for (let b = 0; b < boards; b++) {
    // Each board a slightly different shade.
    g.fillStyle = `rgba(${r() < 0.5 ? '255,220,180' : '40,20,10'},${0.04 + r() * 0.08})`;
    if (vertical) g.fillRect(b * bw, 0, bw, 512);
    else g.fillRect(0, b * bw, 512, bw);
    // Grain lines.
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(${r() < 0.7 ? '40,18,6' : '255,225,190'},${0.05 + r() * 0.12})`;
      g.lineWidth = 0.6 + r() * 1.6;
      g.beginPath();
      const off = b * bw + r() * bw;
      const amp = 1 + r() * 3;
      const freq = 0.01 + r() * 0.03;
      const phase = r() * 10;
      for (let x = 0; x <= 512; x += 8) {
        const y = off + Math.sin(x * freq + phase) * amp;
        if (vertical) g.lineTo(y, x);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    // A knot now and then.
    if (r() < 0.5) {
      const kx = r() * 512;
      const ky = b * bw + bw * (0.3 + r() * 0.4);
      g.fillStyle = 'rgba(50,25,10,0.35)';
      g.beginPath();
      if (vertical) g.ellipse(ky, kx, 3 + r() * 3, 7 + r() * 6, 0, 0, Math.PI * 2);
      else g.ellipse(kx, ky, 7 + r() * 6, 3 + r() * 3, 0, 0, Math.PI * 2);
      g.fill();
    }
    // The seam between boards.
    g.fillStyle = dark;
    if (vertical) g.fillRect(b * bw, 0, 2, 512);
    else g.fillRect(0, b * bw, 512, 2);
  }
  return texture(c);
}

/** Soft green felt with a fine fuzz, a stitched border and a faint emblem in the middle. */
function feltTexture(): THREE.CanvasTexture {
  const size = 1024;
  const [c, g] = canvas(size, size);
  const r = rand(7);
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, '#3f7556');
  grad.addColorStop(1, '#2c5440');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  // Fuzz.
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    g.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
  // Stitched border near the edge.
  g.strokeStyle = 'rgba(235,215,160,0.55)';
  g.lineWidth = 3;
  g.setLineDash([12, 9]);
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.475, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.462, 0, Math.PI * 2);
  g.stroke();
  // A faint die-pip emblem in the middle, like a club's table mark.
  g.strokeStyle = 'rgba(230,210,150,0.12)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.13, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(230,210,150,0.1)';
  for (const [dx, dy] of [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]]) {
    g.beginPath();
    g.arc(size / 2 + dx * size * 0.05, size / 2 + dy * size * 0.05, size * 0.016, 0, Math.PI * 2);
    g.fill();
  }
  return texture(c);
}

/** A night sky with stars and a moon, seen through the shop window. */
function skyTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const r = rand(3);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0d1633');
  grad.addColorStop(1, '#3b3a6b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,255,230,${0.4 + r() * 0.6})`;
    g.fillRect(r() * 256, r() * 200, 1.5, 1.5);
  }
  const moon = g.createRadialGradient(180, 70, 0, 180, 70, 40);
  moon.addColorStop(0, 'rgba(255,250,220,1)');
  moon.addColorStop(0.45, 'rgba(255,245,200,1)');
  moon.addColorStop(0.5, 'rgba(255,240,190,0.35)');
  moon.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = moon;
  g.fillRect(130, 20, 100, 100);
  // Rooftops across the street.
  g.fillStyle = '#141024';
  g.beginPath();
  g.moveTo(0, 256);
  for (const [x, y] of [[0, 210], [40, 210], [40, 190], [70, 170], [100, 190], [100, 215], [150, 215], [150, 185], [175, 185], [175, 200], [210, 200], [235, 178], [256, 195], [256, 256]]) g.lineTo(x, y);
  g.fill();
  g.fillStyle = 'rgba(255,200,110,0.85)';
  for (const [x, y] of [[55, 195], [120, 225], [160, 205], [222, 210]]) g.fillRect(x, y, 6, 8);
  return texture(c);
}

/** The shop's painted sign. */
function signTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 160);
  g.fillStyle = '#5a3720';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#c89b4a';
  g.lineWidth = 8;
  g.strokeRect(10, 10, 492, 140);
  g.fillStyle = '#f2c95c';
  g.font = 'bold 74px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('Idle Die', 256, 76);
  g.font = 'italic 22px Georgia, serif';
  g.fillStyle = '#e8d6b0';
  g.fillText('dice · charms · good company', 256, 128);
  return texture(c);
}

/** A soft round dot, for dust in the lamp light. */
function dotTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(32, 32);
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return texture(c);
}

export interface Room {
  update(now: number): void;
}

export function buildRoom(scene: THREE.Scene): Room {
  const group = new THREE.Group();
  scene.add(group);
  const add = <T extends THREE.Object3D>(o: T, shadows = false): T => {
    if (shadows) o.traverse((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
    });
    group.add(o);
    return o;
  };
  // Small props (books, jars, display dice, coins, window bars) are baked into
  // a few merged meshes with vertex colours: three draw calls instead of two hundred.
  const props: { mesh: THREE.Mesh; color: THREE.Color; kind: 'plain' | 'metal' | 'glass' }[] = [];
  const item = (geo: THREE.BufferGeometry, color: string, kind: 'plain' | 'metal' | 'glass' = 'plain'): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo);
    props.push({ mesh, color: new THREE.Color(color), kind });
    return mesh;
  };
  const bakeProps = (): void => {
    const mats = {
      plain: new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(2.0, 1.9, 1.8) }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.8 }),
      glass: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false }),
    };
    for (const kind of ['plain', 'metal', 'glass'] as const) {
      const geos = props.filter((p) => p.kind === kind).map(({ mesh, color }) => {
        mesh.updateMatrix();
        const g = mesh.geometry.clone().applyMatrix4(mesh.matrix);
        const n = g.getAttribute('position').count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return g;
      });
      if (geos.length) group.add(new THREE.Mesh(mergeGeometries(geos), mats[kind]));
    }
  };

  // ---------- the table ----------
  const tableWood = woodTexture('#7a4526', '#3a1e0e', 6, 21);
  const rimWood = new THREE.MeshStandardMaterial({ map: tableWood, roughness: 0.55, metalness: 0.05, color: '#ffffff' });
  const rimTop = add(new THREE.Mesh(new THREE.RingGeometry(6.28, 6.95, 96, 1), rimWood));
  rimTop.rotation.x = -Math.PI / 2;
  rimTop.position.y = 0.012;
  rimTop.receiveShadow = true;
  const sideWood = tableWood.clone();
  sideWood.repeat.set(8, 0.3);
  const side = add(new THREE.Mesh(
    new THREE.CylinderGeometry(6.98, 6.7, 0.5, 96, 1, true),
    matte('#c08a64', sideWood),
  ));
  side.position.y = -0.24;
  // A rounded, polished bumper around the edge.
  const bumper = add(new THREE.Mesh(
    new THREE.TorusGeometry(6.98, 0.14, 12, 128),
    new THREE.MeshStandardMaterial({ color: '#4a2412', roughness: 0.25, metalness: 0.1 }),
  ));
  bumper.rotation.x = Math.PI / 2;
  bumper.position.y = 0.0;
  bumper.castShadow = true;
  // A brass inlay between the felt and the wood.
  const inlay = add(new THREE.Mesh(
    new THREE.RingGeometry(6.25, 6.33, 96, 1),
    new THREE.MeshStandardMaterial({ color: '#c89b4a', roughness: 0.3, metalness: 0.8 }),
  ));
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.014;
  // Felt has no shine, so the cheap matte material looks the same and costs far less per pixel.
  const feltMat = matte('#ffffff', feltTexture());
  const felt = add(new THREE.Mesh(new THREE.CircleGeometry(6.3, 96), feltMat));
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = 0.005;
  felt.receiveShadow = true;
  // Underneath: a thick top and a pedestal down to the floor.
  const under = add(new THREE.Mesh(new THREE.CylinderGeometry(6.7, 5.6, 0.3, 64), matte('#3a1f10')));
  under.position.y = -0.62;
  const pedestal = add(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, Math.abs(FLOOR_Y) - 0.7, 24), rimWood));
  pedestal.position.y = (FLOOR_Y - 0.7) / 2;

  // ---------- floor and walls ----------
  const floorTex = woodTexture('#5b3a24', '#23140a', 8, 5);
  floorTex.repeat.set(6, 6);
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(60, 60), matte('#d0b8a0', floorTex)));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  // A round rug under the table.
  const rug = add(new THREE.Mesh(new THREE.CircleGeometry(9.5, 64), matte('#7d2f2a')));
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = FLOOR_Y + 0.01;
  const rugEdge = add(new THREE.Mesh(new THREE.RingGeometry(8.6, 9.1, 64), matte('#d8a64a')));
  rugEdge.rotation.x = -Math.PI / 2;
  rugEdge.position.y = FLOOR_Y + 0.02;

  const wallTex = woodTexture('#4a2c1a', '#1c0f07', 10, 9, true);
  wallTex.repeat.set(4, 1);
  const wallMat = matte('#c9a98c', wallTex);
  const wallZ = -11;
  const back = add(new THREE.Mesh(new THREE.PlaneGeometry(44, 16), wallMat));
  back.position.set(0, FLOOR_Y + 8, wallZ);
  for (const sx of [-1, 1]) {
    const sideWall = add(new THREE.Mesh(new THREE.PlaneGeometry(30, 16), wallMat));
    sideWall.position.set(sx * 17, FLOOR_Y + 8, wallZ + 15);
    sideWall.rotation.y = -sx * Math.PI / 2;
  }
  // Wainscot rail along the back wall.
  const rail = item(new THREE.BoxGeometry(44, 0.18, 0.25), '#2e170a');
  rail.position.set(0, FLOOR_Y + 1.9, wallZ + 0.12);

  // ---------- shelves with jars, dice and books ----------
  const r = rand(42);
  const shelfMat = matte('#b07a52', tableWood);
  const diceColors = ['#e2b23c', '#d9774a', '#f3ead8', '#4f93c9', '#9270cc', '#56a872', '#cc4f55', '#2e6e73'];
  const bookColors = ['#7d2f2a', '#2f4f6d', '#3f6b3a', '#8a5a1c', '#5a3a6d'];
  const shelfSpans = [[-15, -5.2], [5.2, 15]];
  for (const [x0, x1] of shelfSpans) {
    for (const y of [2.6, 4.2, 5.8]) {
      const sy = FLOOR_Y + y;
      const board = add(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.14, 0.9), shelfMat));
      board.position.set((x0 + x1) / 2, sy, wallZ + 0.45);
      let x = x0 + 0.4;
      while (x < x1 - 0.5) {
        const kind = r();
        if (kind < 0.35) {
          // A jar of dice.
          const h = 0.6 + r() * 0.4;
          const jar = item(new THREE.CylinderGeometry(0.28, 0.3, h, 16), '#cfe8e0', 'glass');
          jar.position.set(x + 0.3, sy + 0.07 + h / 2, wallZ + 0.45);
          const lid = item(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 16), '#8a5a1c', 'metal');
          lid.position.set(x + 0.3, sy + 0.07 + h + 0.04, wallZ + 0.45);
          for (let i = 0; i < 5; i++) {
            const d = item(new THREE.BoxGeometry(0.16, 0.16, 0.16), diceColors[Math.floor(r() * diceColors.length)]);
            d.position.set(x + 0.3 + (r() - 0.5) * 0.25, sy + 0.16 + i * 0.12, wallZ + 0.45 + (r() - 0.5) * 0.25);
            d.rotation.set(r() * 3, r() * 3, r() * 3);
          }
          x += 0.8;
        } else if (kind < 0.7) {
          // A row of books.
          const n = 3 + Math.floor(r() * 5);
          for (let i = 0; i < n; i++) {
            const h = 0.6 + r() * 0.45;
            const book = item(new THREE.BoxGeometry(0.14, h, 0.6), bookColors[Math.floor(r() * bookColors.length)]);
            book.position.set(x + i * 0.16, sy + 0.07 + h / 2, wallZ + 0.45);
            if (i === n - 1 && r() < 0.5) book.rotation.z = 0.25;
          }
          x += n * 0.16 + 0.35;
        } else if (kind < 0.85) {
          // A big display die.
          const s = 0.35 + r() * 0.2;
          const d = item(new THREE.BoxGeometry(s, s, s), diceColors[Math.floor(r() * diceColors.length)]);
          d.position.set(x + s / 2, sy + 0.07 + s / 2, wallZ + 0.45);
          d.rotation.y = r() * 1.5;
          x += s + 0.35;
        } else {
          // A stack of coins.
          const n = 3 + Math.floor(r() * 6);
          for (let i = 0; i < n; i++) {
            const coin = item(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16), '#e2b23c', 'metal');
            coin.position.set(x + 0.15 + (r() - 0.5) * 0.02, sy + 0.09 + i * 0.042, wallZ + 0.45);
          }
          x += 0.5;
        }
      }
    }
  }

  // ---------- window and sign ----------
  const sky = add(new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshBasicMaterial({ map: skyTexture(), toneMapped: false, color: '#c8c8e8' })));
  sky.position.set(0, FLOOR_Y + 6.6, wallZ + 0.02);
  for (const [w, h, x, y] of [[6.4, 0.25, 0, 2.1], [6.4, 0.25, 0, -2.1], [0.25, 4.4, -3.1, 0], [0.25, 4.4, 3.1, 0], [0.12, 4, 0, 0], [6, 0.12, 0, 0.3]]) {
    const bar = item(new THREE.BoxGeometry(w, h, 0.2), '#2e170a');
    bar.position.set(x, FLOOR_Y + 6.6 + y, wallZ + 0.1);
  }
  const sill = add(new THREE.Mesh(new THREE.BoxGeometry(7, 0.15, 0.7), shelfMat));
  sill.position.set(0, FLOOR_Y + 4.4, wallZ + 0.35);
  const sign = add(new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.3), matte('#ffffff', signTexture())));
  sign.position.set(0, FLOOR_Y + 9.6, wallZ + 0.05);
  // Moonlight through the window, cool against the warm lamp.
  // It comes in at a slant: straight from behind, its mirror glint off glossy
  // top faces lands right in the camera and whites out the hand die.
  const moon = new THREE.DirectionalLight('#9fb4ff', 0.35);
  moon.position.set(-9, 7, wallZ + 2);
  moon.target.position.set(0, 0, 0);
  group.add(moon, moon.target);

  // ---------- the hearth glow (off to the left) and candles ----------
  const hearth = new THREE.PointLight('#ff8a3a', 30, 26, 1.6);
  hearth.position.set(-13, 1.2, -4);
  group.add(hearth);
  // Candle flames are bright enough to bloom; they light nothing, which keeps every pixel cheaper.
  const flames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd27a').multiplyScalar(2.4), toneMapped: false });
  for (const [x, y] of [[-9.5, 2.6], [9.5, 4.2]]) {
    const candle = item(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 12), '#f3ead8');
    candle.position.set(x, FLOOR_Y + y + 0.3, wallZ + 0.6);
    const flame = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), flameMat));
    flame.scale.set(1, 1.8, 1);
    flame.position.set(x, FLOOR_Y + y + 0.62, wallZ + 0.6);
    flames.push(flame);
  }
  bakeProps();

  // ---------- dust drifting in the lamp light ----------
  const count = 160;
  const pos = new Float32Array(count * 3);
  const seeds: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 6.5;
    pos[i * 3] = Math.cos(a) * d;
    pos[i * 3 + 1] = 0.4 + r() * 6;
    pos[i * 3 + 2] = Math.sin(a) * d;
    seeds.push(r() * 100);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = add(new THREE.Points(dustGeo, new THREE.PointsMaterial({
    map: dotTexture(), color: '#ffe2a8', size: 0.07, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
  })));

  return {
    update(now: number) {
      // The fire and candles flicker a little.
      hearth.intensity = 30 + Math.sin(now * 7.3) * 3 + Math.sin(now * 13.1) * 2;
      flames.forEach((f, i) => f.scale.set(1, 1.8 + Math.sin(now * (9 + i) + i) * 0.18 + Math.sin(now * 17.3 + i) * 0.1, 1));
      // Dust rises slowly and sways.
      const p = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        let y = p.getY(i) + 0.0025;
        if (y > 6.4) y = 0.4;
        p.setY(i, y);
        p.setX(i, p.getX(i) + Math.sin(now * 0.3 + seeds[i]) * 0.0015);
      }
      p.needsUpdate = true;
      dust.rotation.y = now * 0.01;
    },
  };
}
