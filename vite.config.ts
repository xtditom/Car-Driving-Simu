import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 3000,
    assetsInlineLimit: 0,
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 600000, hookTimeout: 120000, pool: 'forks' },
});
