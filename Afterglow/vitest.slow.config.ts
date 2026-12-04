import { defineConfig } from 'vitest/config';

// The slow suite, `npm run test:slow`: every *.slow.test.ts. Speed, heap growth and long renders.
// Run on the development machine at the first version and before a release, and by a builder for
// its own plan with `npm run check:task -- <id> --slow`. Not run in CI.
//
// One file at a time: these tests time things and read the heap, and a neighbour running at the
// same moment would be measured too.
export default defineConfig({
  test: {
    environment: 'node',
    pool: 'threads',
    fileParallelism: false,
    include: ['tests/**/*.slow.test.ts', 'tests/**/*.slow.test.tsx'],
    testTimeout: 900_000,
  },
});
