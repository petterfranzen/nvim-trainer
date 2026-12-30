import { defineConfig } from 'vite';

// Relative asset paths, so one build works at the root and in a folder
// (GitHub Pages serves it from /nvim-trainer/).
export default defineConfig({ base: './' });
