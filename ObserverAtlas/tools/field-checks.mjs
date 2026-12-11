// Run from anywhere. Every browser proof works on a private built copy and port.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=new Set(process.argv.slice(2));
if(args.has('--help')||args.size===0){console.log(`Observer’s Atlas field checks
  node tools/field-checks.mjs --reading   navigation, clock, wheel, guide and accessibility
  node tools/field-checks.mjs --science   study interfaces and their shared-clock handoffs
  node tools/field-checks.mjs --print     impressions and the cut-paper kit
  node tools/field-checks.mjs --offline   persistent-profile offline checks
  node tools/field-checks.mjs --all       all four groups
With --all-engines, repeat single-engine harnesses in Chromium, Firefox and WebKit.
Run npm run build before starting. Use npm run check separately for the numerical fixtures.`);process.exit(0)}
const allowed=['--reading','--science','--print','--offline','--all','--all-engines'];for(const a of args)if(!allowed.includes(a))throw Error('Unknown option '+a);
const engines=args.has('--all-engines')?['chromium','firefox','webkit']:['chromium'];
const all=args.has('--all-engines')?['--all']:[];
const runs=[];
const add=(file,extra=[])=>runs.push([file,...extra]);
const includes=g=>args.has(g)||args.has('--all');
if(includes('--reading')){
 for(const f of ['controls-proof','tabletop-proof','loading-proof'])add('tools/'+f+'.mjs');
 for(const f of ['lazy-proof','reader-proof','access-keyboard','register-proof','edition-proof'])add('tools/'+f+'.mjs',all);
 for(const eng of engines){add('tools/access-proof.mjs',[eng]);add('tools/access-proof.mjs',[eng,'--narrow']);add('tools/chart-proof.mjs',[eng]);add('tools/relief-proof.mjs',[eng]);add('tools/globe-proof.mjs',[eng]);add('tools/loupe-proof.mjs',[eng,'--rule']);add('tools/rule-proof.mjs',['--engine='+eng,'--integrated'])}
}
if(includes('--science'))for(const e of engines){
 for(const f of ['tests/cabinet/browser.mjs','tests/eyepiece/browser.mjs','tests/transit/browser.mjs','tools/almanac-proof.mjs','tools/scalewalk-proof.mjs','tools/returns-proof.mjs','tools/saturn-proof.mjs'])add(f,['--engine='+e,'--integrated']);
 add('tests/sightline/browser.mjs',['--engine='+e])
}
if(includes('--print')){add('tools/tables-proof.mjs');add('tools/impression-proof.mjs',all);for(const e of engines){add('tools/paperkit-proof.mjs',['--engine='+e,'--integrated']);add('tools/notebook-proof.mjs',['--engine='+e,'--integrated'])}}
if(includes('--offline'))for(const e of engines)add('tools/offline-proof.mjs',['--engine='+e,'--integrated']);
const failures=[];let n=0;for(const run of runs){console.log('['+(++n)+'/'+runs.length+'] '+run.join(' '));const r=spawnSync(process.execPath,run,{cwd:root,stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0){failures.push(run.join(' '));console.error('Failed this check. Continuing the remaining groups.')}}if(failures.length){console.error('field checks: FAIL '+failures.length+' of '+runs.length+'\n'+failures.join('\n'));process.exit(1)}console.log('field checks: PASS ('+runs.length+' invocations)');
