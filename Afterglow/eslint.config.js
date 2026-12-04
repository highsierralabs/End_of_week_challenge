// Style plus the module boundaries architecture.md section 3 depends on.
import tseslint from 'typescript-eslint';

const browserGlobals = { process: 'readonly', console: 'readonly', URL: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly', fetch: 'readonly', Buffer: 'readonly' };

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
    // Pure layers: they run in the worklet, in workers and in Node. No DOM, no clocks, no chance.
    files: ['src/contracts/**/*.ts', 'src/dsp/**/*.ts', 'src/composer/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { regex: '^(\\.\\./)+(app|ui|viz|audio|state|demos)(/|$)', message: 'Pure layers import only contracts, dsp and composer.' },
        { regex: '^(preact|@preact)', message: 'Pure layers have no UI.' },
      ] }],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Pure layers are deterministic: use a seeded generator.' },
        { object: 'Date', property: 'now', message: 'Pure layers have no clocks.' },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'navigator', 'localStorage'],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: browserGlobals },
  },
);
