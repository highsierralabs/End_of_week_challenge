export default [{files:['**/*.js','**/*.mjs'], rules:{
  'no-unused-vars':['error',{args:'after-used',argsIgnorePattern:'^_'}],
  'no-unreachable':'error','no-dupe-keys':'error','no-constant-condition':['error',{checkLoops:false}],
  'no-fallthrough':'error','no-redeclare':'error','no-self-assign':'error','no-unsafe-finally':'error'
}}]
