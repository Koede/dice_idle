export type NumberFormat = 'suffix' | 'sci' | 'full';

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'UDc', 'DDc', 'TDc', 'QaDc', 'QiDc', 'SxDc', 'SpDc', 'OcDc', 'NoDc', 'Vg'];

export function formatNumber(n: number, mode: NumberFormat = 'suffix'): string {
  if (!Number.isFinite(n)) return '∞';
  if (n < 0) return '-' + formatNumber(-n, mode);
  // Small amounts keep two decimals (a hand flip pays 1.25), without trailing zeros.
  if (n < 1000) return n < 10 && n % 1 !== 0 ? String(Math.floor(n * 100 + 1e-9) / 100) : Math.floor(n).toString();
  if (mode === 'full') return Math.floor(n).toLocaleString('en-US');
  if (mode === 'sci') {
    const e = Math.floor(Math.log10(n));
    return (n / 10 ** e).toFixed(2) + 'e' + e;
  }
  const tier = Math.floor(Math.log10(n) / 3);
  // Past the last named size, fall back to powers of ten.
  if (tier >= SUFFIXES.length) return formatNumber(n, 'sci');
  const scaled = n / 10 ** (tier * 3);
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  // Round down, so 999.7M shows as 999M rather than 1000M.
  const shown = Math.floor(scaled * 10 ** digits + 1e-9) / 10 ** digits;
  return shown.toFixed(digits) + SUFFIXES[tier];
}

export function formatDuration(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}
