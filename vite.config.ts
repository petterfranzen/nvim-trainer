import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so one build works at the root and in a folder
  // (the games site serves it from /vim-quest/).
  base: './',
  // A file that is missing is a 404, as on the games site, and not a page.
  appType: 'mpa',
  // The maze, and the 19 levels it grew out of.
  build: { rollupOptions: { input: ['index.html', 'levels.html'] } },
  preview: {
    // What the games site allows its pages (hosting/security-headers.conf in
    // ghost-in-the-machine), so the playtests run under the same rules.
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; " +
        "img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; " +
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    },
  },
});
