import type { HelperDef } from '../core/data';

// Helper portraits, drawn on a canvas so the game needs no image files.
// Cozy, round, toy-like figures: one per role, each with a prop.

const cache = new Map<string, HTMLCanvasElement>();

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
  ctx.translate(178, 236);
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

/** A 256 x 320 portrait of a helper, with a clear background. */
export function portrait(def: HelperDef): HTMLCanvasElement {
  const cached = cache.get(def.id);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  const { skin, outfit, accent } = def.look;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2a1a12';
  ctx.lineWidth = 5;

  // Body: a rounded robe with a scarf or apron.
  ctx.fillStyle = outfit;
  ctx.beginPath();
  ctx.moveTo(70, 316);
  ctx.quadraticCurveTo(62, 200, 128, 180);
  ctx.quadraticCurveTo(194, 200, 186, 316);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  roundRect(ctx, 102, 200, 52, 108, 14);
  ctx.globalAlpha = def.id === 'smith' ? 1 : 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.stroke();

  // Head.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(128, 128, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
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
  ctx.arc(108, 124, 6, 0, Math.PI * 2);
  ctx.arc(148, 124, 6, 0, Math.PI * 2);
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
  // Hands holding the prop.
  ctx.fillStyle = skin;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(160, 252, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  prop(ctx, def);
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
