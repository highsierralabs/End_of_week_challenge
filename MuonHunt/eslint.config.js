// Style plus the module boundaries architecture.md section 8 depends on.
import tseslint from 'typescript-eslint';

const nodeGlobals = { process: 'readonly', console: 'readonly', URL: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly', fetch: 'readonly', Buffer: 'readonly' };

export default tseslint.config(
  { ignores: ['node_modules/**', 'dist/**', 'shots/**', 'test-results/**', 'public/**'] },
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
    // Pure layers: they run in the worker and in Node tests. No DOM, no UI, no clocks, no
    // unseeded randomness.
    files: ['src/physics/**/*.ts', 'src/geometry/**/*.ts', 'src/analysis/**/*.ts', 'src/sites/**/*.ts', 'src/data/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'localStorage'],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Take a seeded generator as an argument.' },
        { object: 'Date', property: 'now', message: 'Pure layers have no clocks.' },
        { object: 'performance', property: 'now', message: 'Pure layers have no clocks.' },
      ],
      'no-restricted-imports': ['error', { patterns: [
        { regex: '(^|/)(render|ui|app|audio|game|engine)(/|$)', message: 'Pure layers import only contracts, data and the layers below them.' },
        { regex: '^(preact|@preact|three)', message: 'Pure layers have no UI or graphics.' },
      ] }],
    },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ regex: '(^|/)(ui|app|audio|game|physics|analysis|engine|sites)(/|$)', message: 'The scene sees only contracts (and geometry for shapes).' }] }] },
  },
  {
    files: ['src/ui/**/*.ts', 'src/ui/**/*.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ regex: '(^|/)(render|app|audio|physics|analysis|engine)(/|$)', message: 'The UI talks to the store through contracts only.' }] }] },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: nodeGlobals },
  },
);
