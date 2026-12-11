import type { HelperDef } from '../core/data';

// Helper portraits, drawn on a canvas so the game needs no image files.
// Cozy, round, toy-like figures: one per role, each with a prop.

const cache = new Map<string, HTMLCanvasElement>();

/** Lightens (amount > 0) or darkens (amount < 0) a #rrggbb colour. */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function prop(ctx: CanvasRenderingContext2D, def: HelperDef): void {
  const { accent } = def.look;
  ctx.save();
  ctx.translate(128, 262);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#2a1a12';
  switch (def.look.prop) {
    case 'dice': {
      ctx.rotate(-0.2);
      ctx.fillStyle = '#f6efe2';
      roundRect(ctx, -24, -24, 48, 48, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c8553d';
      for (const [x, y] of [[-11, -11], [11, 11], [0, 0], [11, -11], [-11, 11]]) {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'bag': {
      ctx.fillStyle = '#b98a4b';
      ctx.beginPath();
      ctx.ellipse(0, 6, 30, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8a6232';
      ctx.fillRect(-12, -28, 24, 12);
      ctx.fillStyle = accent;
      ctx.font = 'bold 30px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P', 0, 9);
      break;
    }
    case 'clover': {
      ctx.fillStyle = accent;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2 + 0.4);
        ctx.beginPath();
        ctx.ellipse(0, -16, 12, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(10, 30, 0, 42);
      ctx.stroke();
      break;
    }
    case 'glass': {
      ctx.rotate(0.5);
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(-6, 18, 12, 36);
      ctx.strokeRect(-6, 18, 12, 36);
      ctx.fillStyle = 'rgba(190, 225, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(0, -6, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = accent;
      ctx.stroke();
      break;
    }
    case 'hammer': {
      ctx.rotate(-0.5);
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(-6, -10, 12, 60);
      ctx.strokeRect(-6, -10, 12, 60);
      ctx.fillStyle = '#9ea4aa';
      roundRect(ctx, -30, -34, 60, 26, 6);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function hat(ctx: CanvasRenderingContext2D, def: HelperDef): void {
  const { hat: color, accent } = def.look;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#2a1a12';
  ctx.lineWidth = 5;
  switch (def.id) {
    case 'roller': // knitted cap with a pompom
      ctx.beginPath();
      ctx.arc(128, 104, 58, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(68, 96, 120, 16);
      ctx.strokeRect(68, 96, 120, 16);
      ctx.beginPath();
      ctx.arc(128, 44, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'banker': // tall hat with a gold band
      roundRect(ctx, 86, 20, 84, 82, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(62, 96, 132, 14);
      ctx.strokeRect(62, 96, 132, 14);
      ctx.fillStyle = accent;
      ctx.fillRect(88, 78, 80, 12);
      break;
    case 'charmer': // soft pointed hat with a star
      ctx.beginPath();
      ctx.moveTo(60, 108);
      ctx.quadraticCurveTo(110, 60, 150, 10);
      ctx.quadraticCurveTo(170, 70, 198, 108);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 7 : 16;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        ctx.lineTo(132 + Math.cos(a) * r, 70 + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case 'spotter': // flat cap
      ctx.beginPath();
      ctx.ellipse(128, 94, 62, 30, 0, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(160, 100, 40, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'smith': // headband; the beard is drawn with the face
      ctx.fillStyle = accent;
      ctx.fillRect(72, 92, 112, 14);
      ctx.strokeRect(72, 92, 112, 14);
      break;
  }
}

/** A 256 x 320 (drawn at 2x) portrait of a helper, with a clear background. */
export function portrait(def: HelperDef): HTMLCanvasElement {
  const cached = cache.get(def.id);
  if (cached) return cached;
  const c = document.createElement('canvas');
  // Drawn at double size so the figures stay crisp at the table.
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d')!;
  ctx.scale(2, 2);
  const { skin, outfit, accent } = def.look;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2a1a12';
  ctx.lineWidth = 5;

  // Body: shoulders and chest, seen from the waist up behind the table.
  ctx.save();
  ctx.shadowColor = 'rgba(20, 10, 5, 0.35)';
  ctx.shadowBlur = 10;
  const robe = ctx.createLinearGradient(0, 180, 0, 320);
  robe.addColorStop(0, shade(outfit, 0.18));
  robe.addColorStop(1, shade(outfit, -0.28));
  ctx.fillStyle = robe;
  ctx.beginPath();
  ctx.moveTo(34, 320);
  ctx.bezierCurveTo(30, 230, 60, 190, 128, 184);
  ctx.bezierCurveTo(196, 190, 226, 230, 222, 320);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.stroke();
  // A scarf, apron or vest in the accent colour.
  ctx.fillStyle = accent;
  ctx.globalAlpha = def.id === 'smith' ? 1 : 0.9;
  ctx.beginPath();
  ctx.moveTo(98, 190);
  ctx.lineTo(158, 190);
  ctx.lineTo(150, 320);
  ctx.lineTo(106, 320);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.stroke();
  // Arms reaching forward to the table edge.
  ctx.lineCap = 'round';
  for (const [sx, sy, hx, hy] of [[62, 214, 86, 288], [194, 214, 170, 288]]) {
    ctx.strokeStyle = '#2a1a12';
    ctx.lineWidth = 40;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx - (hx - sx) * 0.3, (sy + hy) / 2 + 10, hx, hy);
    ctx.stroke();
    ctx.strokeStyle = shade(outfit, -0.1);
    ctx.lineWidth = 31;
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#2a1a12';
  ctx.lineWidth = 5;

  // Head.
  const face = ctx.createRadialGradient(108, 104, 8, 128, 128, 64);
  face.addColorStop(0, shade(skin, 0.14));
  face.addColorStop(1, shade(skin, -0.16));
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(128, 128, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Ears.
  ctx.fillStyle = shade(skin, -0.08);
  for (const x of [72, 184]) {
    ctx.beginPath();
    ctx.ellipse(x, 134, 9, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (def.id === 'smith') {
    ctx.fillStyle = def.look.hat;
    ctx.beginPath();
    ctx.moveTo(84, 140);
    ctx.quadraticCurveTo(128, 236, 172, 140);
    ctx.quadraticCurveTo(128, 170, 84, 140);
    ctx.fill();
    ctx.stroke();
  }
  // Cheeks, eyes and a smile.
  ctx.fillStyle = 'rgba(230, 110, 100, 0.45)';
  ctx.beginPath();
  ctx.arc(98, 142, 11, 0, Math.PI * 2);
  ctx.arc(158, 142, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath();
  ctx.arc(108, 124, 7, 0, Math.PI * 2);
  ctx.arc(148, 124, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(110.5, 121.5, 2.4, 0, Math.PI * 2);
  ctx.arc(150.5, 121.5, 2.4, 0, Math.PI * 2);
  ctx.fill();
  if (def.id !== 'smith') {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 142, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  if (def.id === 'spotter') {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(108, 124, 14, 0, Math.PI * 2);
    ctx.moveTo(162, 124);
    ctx.arc(148, 124, 14, 0, Math.PI * 2);
    ctx.moveTo(122, 124);
    ctx.lineTo(134, 124);
    ctx.stroke();
  }
  hat(ctx, def);
  // The prop, held in both hands at the table edge.
  prop(ctx, def);
  ctx.fillStyle = skin;
  ctx.lineWidth = 5;
  for (const x of [86, 170]) {
    ctx.beginPath();
    ctx.arc(x, 288, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  cache.set(def.id, c);
  return c;
}

const urls = new Map<string, string>();

/** The portrait as an image URL for the side panel. */
export function portraitUrl(def: HelperDef): string {
  let u = urls.get(def.id);
  if (!u) {
    u = portrait(def).toDataURL('image/png');
    urls.set(def.id, u);
  }
  return u;
}
