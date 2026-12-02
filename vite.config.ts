import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { outDir: 'dist', chunkSizeWarningLimit: 1200 },
  test: { include: ['game/tests/**/*.test.ts'], environment: 'node' },
} as any);
