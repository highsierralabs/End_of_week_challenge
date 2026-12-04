// Style plus the module boundaries architecture.md section 3 depends on.
import tseslint from 'typescript-eslint';

const nodeGlobals = { process: 'readonly', console: 'readonly', URL: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly', fetch: 'readonly', Buffer: 'readonly' };

export default tseslint.config(
  { ignores: ['node_modules/**', 'dist/**', 'shots/**', 'test-results/**', 'public/**', 'data-src/**'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-restricted-syntax': ['error', { selector: 'TSEnumDeclaration', message: 'Use an `as const` object, not enum.' }],
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    // Pure layers: they run in the simulation worker and in Node tests. No DOM, no UI.
    files: ['src/contracts/**/*.ts', 'src/physics/**/*.ts', 'src/sim/**/*.ts', 'src/data/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { regex: '^(\\.\\./)+(app|ui|render|gfx|sph|camera|state|audio|interact|tour|missions|ship)(/|$)', message: 'Pure layers import only contracts, physics, data and sim.' },
        { regex: '^(preact|@preact)', message: 'Pure layers have no UI.' },
      ] }],
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'localStorage'],
    },
  },
  {
    // Physics is deterministic: the same inputs give the same numbers on every machine.
    files: ['src/contracts/**/*.ts', 'src/physics/**/*.ts', 'src/data/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Physics is deterministic: take a seeded generator as an argument.' },
        { object: 'Date', property: 'now', message: 'Physics has no clocks.' },
        { object: 'performance', property: 'now', message: 'Physics has no clocks.' },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: nodeGlobals },
  },
);
