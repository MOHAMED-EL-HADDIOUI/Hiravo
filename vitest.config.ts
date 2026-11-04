import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@hiravo/contracts': path.resolve(__dirname, './packages/contracts/src/index.ts'),
      '@hiravo/permissions': path.resolve(__dirname, './packages/permissions/src/index.ts'),
      '@hiravo/logger': path.resolve(__dirname, './packages/logger/src/index.ts'),
      '@hiravo/db': path.resolve(__dirname, './packages/db/src/index.ts'),
    },
  },
  test: {
    globals: true,
    fileParallelism: false, // Run test files sequentially to avoid concurrent database schema migrations
    testTimeout: 30000,
  },
});
