// Placeholder sounds made with Web Audio, so the prototype needs no audio files.

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(value: boolean): void {
  muted = value;
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a click or key press so the browser allows sound afterwards. */
export function unlockAudio(): void {
  audio();
}

/** A short woody clack for a die landing. */
export function clack(volume = 0.25): void {
  const a = audio();
  if (!a) return;
  const length = Math.floor(a.sampleRate * 0.05);
  const buffer = a.createBuffer(1, length, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1400 + Math.random() * 900;
  const gain = a.createGain();
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(a.destination);
  src.start();
}

/** A soft chime for buying, hiring and merging. */
export function chime(pitch = 660, volume = 0.12): void {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = pitch;
  const gain = a.createGain();
  gain.gain.setValueAtTime(volume, a.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.5);
  osc.connect(gain).connect(a.destination);
  osc.start();
  osc.stop(a.currentTime + 0.5);
}

/** One soft note, scheduled a little ahead. */
function note(a: AudioContext, pitch: number, at: number, length: number, volume: number, type: OscillatorType = 'sine'): void {
  const osc = a.createOscillator();
  osc.type = type;
  osc.frequency.value = pitch;
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, a.currentTime + at);
  gain.gain.exponentialRampToValueAtTime(volume, a.currentTime + at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + at + length);
  osc.connect(gain).connect(a.destination);
  osc.start(a.currentTime + at);
  osc.stop(a.currentTime + at + length + 0.02);
}

/** A bright two-note "ka-ching" for buying something. */
export function coin(volume = 0.07): void {
  const a = audio();
  if (!a) return;
  note(a, 1568, 0, 0.12, volume, 'triangle');
  note(a, 2093, 0.07, 0.35, volume, 'triangle');
}

/** A little rising run of notes; more steps for bigger moments. */
export function arpeggio(steps = 3, base = 523, volume = 0.08): void {
  const a = audio();
  if (!a) return;
  const scale = [0, 4, 7, 12, 16, 19, 24];
  for (let i = 0; i < steps; i++) note(a, base * 2 ** (scale[i % scale.length] / 12), i * 0.08, 0.5, volume, 'triangle');
}

/** A short fanfare for a new die or a finished goal. */
export function fanfare(volume = 0.09): void {
  const a = audio();
  if (!a) return;
  arpeggio(4, 523, volume);
  for (const p of [1047, 1319, 1568]) note(a, p, 0.36, 0.9, volume * 0.8, 'sine');
}
