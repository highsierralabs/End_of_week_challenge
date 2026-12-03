export default [{
  files: ['src/**/*.js', 'scripts/**/*.mjs', 'tests/**/*.js'],
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
  rules: {
    'constructor-super':'error', 'no-unreachable':'error', 'no-dupe-args':'error',
    'no-dupe-else-if':'error', 'no-dupe-keys':'error', 'no-duplicate-case':'error',
    'no-fallthrough':'error', 'no-self-assign':'error', 'no-unsafe-finally':'error',
    'valid-typeof':'error', 'use-isnan':'error', 'no-const-assign':'error',
    'no-constant-binary-expression':'error', 'no-async-promise-executor':'error',
    'no-unused-vars':['error', {'args':'after-used', 'argsIgnorePattern':'^_'}]
  }
}];
