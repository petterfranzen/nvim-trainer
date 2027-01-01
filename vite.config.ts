import { defineConfig } from 'vite';

export default defineConfig({
  // The maze, and the 19 levels it grew out of.
  build: { rollupOptions: { input: ['index.html', 'levels.html'] } },
});
