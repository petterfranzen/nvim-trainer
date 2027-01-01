import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so one build works at the root and in a folder
  // (GitHub Pages serves it from /nvim-trainer/).
  base: './',
  // The maze, and the 19 levels it grew out of.
  build: { rollupOptions: { input: ['index.html', 'levels.html'] } },
});
