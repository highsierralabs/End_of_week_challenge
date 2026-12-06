import { defineConfig } from 'vitest/config';

// Node tests only: no GPU, no browser. CI runs these.
export default defineConfig({
  test: {
    environment: 'node',
    pool: 'threads',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    exclude: ['node_modules/**'],
    testTimeout: 120_000,
    passWithNoTests: true,
  },
});
