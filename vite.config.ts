import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so one build works at the root and in a folder
  // (GitHub Pages serves it from /nvim-trainer/).
  base: './',
  // The game, and the trial of it as one maze.
  build: { rollupOptions: { input: ['index.html', 'maze.html'] } },
});
