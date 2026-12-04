import { defineConfig } from 'vitest/config';

// The suite `npm test` runs: in CI on every push, in the repository gate, and in every plan's
// check. It holds tests of what the code does. Tests of how fast it is or how much it allocates,
// and long renders, are named *.slow.test.ts and run by `npm run test:slow` (vitest.slow.config.ts):
// they measure the machine as much as the code, and CI runners are not this machine.
//
// The pool is pinned so that CI, the gate and a sandboxed agent all run the tests the same way.
export default defineConfig({
  test: {
    environment: 'node',
    pool: 'threads',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    exclude: ['tests/**/*.slow.test.ts', 'tests/**/*.slow.test.tsx', 'node_modules/**'],
    testTimeout: 120_000,
  },
});
