import { defineConfig } from 'vite';

// One bundle, so the single-file build (scripts/single-file.mjs) can inline it.
// The idle game and Run mode are still loaded lazily: their code only runs once picked on the title screen.
export default defineConfig({
  build: { rollupOptions: { output: { inlineDynamicImports: true } } },
});
