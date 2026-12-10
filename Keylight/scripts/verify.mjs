// Extended local checks after npm run build. These are intentionally outside the fast gate.
import {spawnSync} from 'node:child_process'
const checks=[
  ['rehearse'],['interaction-check'],['library-check'],['phrases-check'],['paint-check'],
  ['presets-check'],['tour-check'],['stage-check'],['showcase-check'],['audit'],
  ['audio-check','--all'],['io-check','chromium','firefox','webkit'],['alignment-check','--all'],
  ['tools-check'],['recording-check'],['movie-check']
]
const flags=new Set(process.argv.slice(2))
const selected=flags.has('--no-ffmpeg')?checks.slice(0,-3):checks
if(flags.has('--list'))console.log(selected.map(args=>args.join(' ')).join('\n'))
else for(const [name,...args] of selected){
  console.log('Running',name)
  const done=spawnSync(process.execPath,['scripts/'+name+'.mjs',...args],{stdio:'inherit'})
  if(done.status!==0)process.exit(done.status??1)
}
