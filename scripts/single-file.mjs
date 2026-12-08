// Builds dist/idle-die.html: the whole game in one self-contained file.
// Run `npm run build` first.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
let html = readFileSync(join(dist, 'index.html'), 'utf8').replace(/^<!doctype html>/i, '<!DOCTYPE html>');
html = html.replace(/<link rel="stylesheet"[^>]*href="\/?([^"]+)"[^>]*>/, (_, file) => {
  return `<style>${readFileSync(join(dist, file), 'utf8')}</style>`;
});
html = html.replace(/<script type="module"[^>]*src="\/?([^"]+)"[^>]*><\/script>/, (_, file) => {
  const js = readFileSync(join(dist, file), 'utf8').replace(/<\/script/gi, '<\\/script');
  // A function replacement keeps `$` sequences in the bundle intact.
  return `<script type="module">${js}</script>`;
});
writeFileSync(join(dist, 'idle-die.html'), html);
console.log('wrote dist/idle-die.html', (html.length / 1024).toFixed(0) + ' KB');
