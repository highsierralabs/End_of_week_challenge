import ts from 'typescript-eslint'
export default [
  {files:['**/*.ts'],languageOptions:{parser:ts.parser},plugins:{'@typescript-eslint':ts.plugin},rules:{
    '@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_'}],
    '@typescript-eslint/no-explicit-any':'error'
  }},
  {files:['**/*.ts','**/*.mjs'],rules:{'no-unreachable':'error','no-self-assign':'error','no-fallthrough':'error','no-unsafe-finally':'error','no-dupe-keys':'error'}}
]
