import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { devApi } from './vite.dev-api.ts';

export default defineConfig({
  plugins: [react(), devApi()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'api/**/*.test.ts'],
    pool: 'threads',
    maxWorkers: 1,
    clearMocks: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: false,
    restoreMocks: true,
  },
});