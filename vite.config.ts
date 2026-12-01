import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The address the app is served from. '/' locally; the GitHub Pages
  // workflow builds with OMNIA_BASE=/Omnia/ (the repository's sub-path).
  base: process.env.OMNIA_BASE ?? '/',
  server: { port: 5173, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
