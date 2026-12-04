import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readdir,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';

const root=fileURLToPath(new URL('../',import.meta.url));
const qa=new URL('./qa/',import.meta.url);
const require=createRequire(import.meta.url);
const manual=new Set(['incident-audit.mjs','changeover-audit.mjs','workpaper-audit.mjs']);
const diagnostics=new Set(['compatibility.mjs','handheld-return.mjs','home-screen.mjs','load-boundaries.mjs','nonvisual-visit.mjs','offline-repair.mjs','offline-restart.mjs','panorama.mjs','performance.mjs','sustained-play.mjs','trace-accessibility.mjs']);
const usage=`npm run verify:release [-- browser|diagnostics|all|--list|--help]

browser (default)  Run automated Chromium behavior checks against one fresh build.
diagnostics        Run cross-engine checks, cold-load measurements and sustained play.
all                Run both groups with one source check and one production build.
--list             Print the checks discovered in this checkout.

Install this folder's pinned tools with npm ci. Install the browser binaries with
npx playwright install chromium (browser) or npx playwright install (diagnostics/all).
On a Linux host missing shared libraries, add --with-deps to the Playwright install.

Manual protocols:
  node scripts/qa/incident-audit.mjs blind RUN [SAMPLE]   then compare RUN
  node scripts/qa/return-visit.mjs blind RUN              then compare RUN
  node scripts/qa/changeover-audit.mjs blind RUN          then compare RUN
  node scripts/qa/workpaper-audit.mjs blind RUN [SAMPLE]  then compare RUN
Each needs a fresh run name and a reviewer's recorded decisions before comparison.
The automated return-visit check uses its regular visit mode.`;

const seconds=ms=>(ms/1000).toFixed(1)+'s';

async function discover() {
  const files=(await readdir(qa,{withFileTypes:true})).filter(e=>e.isFile() && e.name.endsWith('.mjs'))
    .map(e=>e.name).sort();
  return {
    browser:['scripts/smoke.mjs','scripts/pack/bench-copy.mjs',
      ...files.filter(f=>!manual.has(f) && !diagnostics.has(f)).map(f=>'scripts/qa/'+f)],
    diagnostics:files.filter(f=>diagnostics.has(f)).map(f=>'scripts/qa/'+f)
  };
}

async function preflight(group) {
  const [major,minor,patch]=process.versions.node.split('.').map(Number);
  if(major!==24 || minor<14 || (minor===14 && patch<1)) throw Error('This checkout requires Node >=24.14.1 <25; found '+process.version+'.');
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  for(const name of Object.keys(pkg.devDependencies)) {
    try {require.resolve(name);}
    catch {throw Error('Missing package '+name+'. Run npm ci in the NightClerk folder.');}
  }
  const playwright=await import('playwright');
  const engines=group==='browser'?['chromium']:['chromium','firefox','webkit'];
  for(const name of engines) {
    const type=playwright[name];
    try {
      // compatibility.mjs uses executablePath() to decide which engines to try.
      if(group!=='browser' && !existsSync(type.executablePath())) throw Error('Missing '+type.executablePath());
      // A default Chromium launch also checks the separate headless shell.
      const browser=await type.launch();
      console.log(name+' '+browser.version());
      await browser.close();
    } catch(error) {
      throw Error('Cannot start '+name+'. Install its pinned binary with npx playwright install '+name+
        ' and check the host libraries.\n'+error.message);
    }
  }
}

function run(label,command,args) {
  const started=performance.now();
  console.log('\n▶ '+label);
  const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});
  const elapsed=seconds(performance.now()-started);
  if(result.status!==0) {
    process.exitCode=result.status ?? 1;
    throw Error(label+' failed after '+elapsed+' ('+(result.error?.message ?? result.signal ?? 'exit '+result.status)+').');
  }
  console.log('✓ '+label+' · '+elapsed);
}

async function main(args) {
  const group=args[0]??'browser';
  if(args.length>1 || !['browser','diagnostics','all','--help','--list'].includes(group)) {
    process.exitCode=2;
    throw Error('Unknown verification option.\n'+usage);
  }
  if(group==='--help') {console.log(usage);return;}
  const groups=await discover();
  if(group==='--list') {
    for(const [name,items] of Object.entries(groups)) console.log(name+' ('+items.length+')\n  '+items.join('\n  '));
    console.log('manual\n  '+[...manual,'return-visit.mjs'].map(f=>'scripts/qa/'+f+' blind/compare').join('\n  '));
    return;
  }
  const checks=group==='all'?[...groups.browser,...groups.diagnostics]:groups[group];
  const start=performance.now();
  await preflight(group);
  // Honour the project's canonical source gate even when invoked outside npm.
  if(process.env.npm_execpath) run('npm run check',process.execPath,[process.env.npm_execpath,'run','check']);
  else if(process.platform==='win32') run('npm run check','cmd.exe',['/d','/c','npm run check']);
  else run('npm run check','npm',['run','check']);
  run('production build',process.execPath,['scripts/build.mjs']);
  for(const file of checks) run(file,process.execPath,[file]);
  console.log('\nPASS '+group+' · '+checks.length+' QA programs · '+seconds(performance.now()-start)+' including prerequisites, source checks and build.');
}

try {await main(process.argv.slice(2));}
catch(error) {console.error(error.message);process.exitCode ||= 1;}
