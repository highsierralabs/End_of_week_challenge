import {withPlate,ready} from './browser.mjs';import {readFile} from 'node:fs/promises';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';
await withPlate(async(b,u)=>{const p=await b.newPage({acceptDownloads:true});await ready(p,u);await p.locator('#guide').click();await p.locator('[data-tab=handling]').click();
 const request=p.waitForEvent('download');await p.locator('#downloadTables').click();const d=await request,path=await d.path();assert.equal(d.suggestedFilename(),'observer-atlas-reference-tables.zip');
 const verify=`import sys, zipfile, json, hashlib, pathlib
z=zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
base='observer-atlas/tables/'
for row in json.loads(z.read(base+'FILES.json')):
 data=z.read(base+row['file'])
 assert data==pathlib.Path(row['source']).read_bytes()
 assert hashlib.sha256(data).hexdigest()==row['sha256'] and len(data)==row['bytes']
assert len(json.loads(z.read(base+'stars/hyg-atlas.json')))==3783
assert 'David Nash' in z.read(base+'START-HERE.txt').decode()
assert len(json.loads(z.read(base+'positions/horizons.json'))['dates'])==13
print('Verified every archived source and digest, 3783 star entries and 13 position epochs.')`;
 const r=spawnSync('python',['-c',verify,path],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);console.log(r.stdout.trim()+' ZIP bytes '+(await readFile(path)).length);await d.delete();await p.close()});
