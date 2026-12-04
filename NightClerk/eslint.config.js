export default [{
  files: ['src/**/*.js', 'scripts/**/*.mjs', 'tests/**/*.js'],
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
  rules: {
    'no-unused-vars': ['error', {argsIgnorePattern: '^_'}],
    'no-constant-binary-expression': 'error', 'no-dupe-keys': 'error',
    'no-unreachable': 'error', 'no-fallthrough': 'error', 'no-const-assign': 'error',
    'no-self-assign': 'error', 'no-unsafe-finally': 'error', 'valid-typeof': 'error'
  }
}];
