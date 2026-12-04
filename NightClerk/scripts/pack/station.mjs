import {build} from 'esbuild';
import {readFile, unlink, writeFile} from 'node:fs/promises';
import {dirname, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const pages = ['index.html', 'commission/index.html'];

async function packPage(sourceRoot, distRoot, path) {
  const documentPath = resolve(sourceRoot, path);
  const documentDir = dirname(documentPath);
  const html = await readFile(documentPath, 'utf8');
  const styleTag = /^[ \t]*<link rel="stylesheet" href="([^"]+)"\s*\/?>[ \t]*\r?\n/gm;
  const links = [...html.matchAll(styleTag)];
  const styles = links.map(match => match[1]);
  const scripts = [...html.matchAll(/<script type="module" src="([^"]+)"><\/script>/g)];
  if (!styles.length || scripts.length !== 1) throw Error('Expected styles and one module entry in '+path);

  const settings = {
    absWorkingDir: sourceRoot,
    bundle: true,
    minify: true,
    target: 'es2022',
    legalComments: 'inline',
    metafile: true,
    write: false
  };
  // Retain each entry's original directory so artwork URLs resolved against
  // import.meta.url still work at any deployment prefix.
  const script = resolve(documentDir, scripts[0][1]);
  const style = resolve(documentDir, styles[0]);
  const outputPath = input => resolve(distRoot, relative(sourceRoot, input));
  const scriptOutput = outputPath(script);
  const split = path==='index.html';
  const products = await Promise.all([
    build({...settings, entryPoints:[script], format:'esm', ...(split
      ? {splitting:true,outdir:dirname(scriptOutput),chunkNames:'[name]-[hash]'}
      : {outfile:scriptOutput})}),
    build({...settings, stdin:{
      contents: styles.map(href => '@import '+JSON.stringify(href)+';').join('\n'),
      resolveDir: documentDir,
      loader:'css'
    }, outfile:outputPath(style)})
  ]);
  // Only the first link remains. Its bundled sheet follows the source order,
  // including @imports nested in individual sheets.
  let document = html.replace(styleTag, (tag, _href, offset) =>
    offset === links[0].index ? tag : '');
  let readerDocument;
  if (split) {
    const outputs=products[0].metafile.outputs;
    const [,desk]=Object.entries(outputs).find(([name])=>resolve(sourceRoot,name)===scriptOutput);
    const url=name=>'./'+relative(dirname(scriptOutput),resolve(sourceRoot,name)).split(sep).join('/');
    // Make static shared code available during the initial HTML fetch without
    // preloading the optional module. esbuild supplies revisioned chunk names.
    const preload=desk.imports.filter(i=>i.kind==='import-statement').map(i=>
      '    <link rel="modulepreload" href="'+url(i.path)+'">').join('\n');
    const optional=desk.imports.find(i=>i.kind==='dynamic-import');
    if (!optional) throw Error('Expected the optional desk tools module.');
    const reader=await readFile(resolve(sourceRoot,'reader.html'),'utf8');
    const readerPreloads=outputs[optional.path].imports.filter(i=>i.kind==='import-statement').map(i=>
      '<link rel="modulepreload" href="'+url(i.path)+'">').join('\n');
    readerDocument=reader.replace('content="./desk/optional.js"','content="'+url(optional.path)+'"')
      .replace('</head>',readerPreloads+'\n</head>');
    if(!readerDocument.includes('content="'+url(optional.path)+'"')) throw Error('Missing public worksheet entry.');
    document=document.replace('</head>',preload+'\n  </head>')
      .replace(scripts[0][0],scripts[0][0].replace('<script ','<script data-tools="'+url(optional.path)+'" '));
  }
  const startup=/<script data-startup src="([^"]+)"><\/script>/.exec(document);
  if(!startup) throw Error('Missing startup recovery script in '+path);
  const startupPath=resolve(documentDir,startup[1]);
  const recovery=await readFile(startupPath,'utf8');
  document=document.replace(startup[0],()=>'<script data-startup>'+recovery+'</script>');
  return {products, path: resolve(distRoot, path), document, startupPath, readerDocument};
}

/** Pack a freshly copied station before the offline asset catalogue is computed. */
export async function packStation(sourceURL, distURL) {
  const sourceRoot = resolve(fileURLToPath(sourceURL));
  const distRoot = resolve(fileURLToPath(distURL));
  if (sourceRoot === distRoot) throw Error('Pack the copied station into a separate directory.');
  const documents = await Promise.all(pages.map(path => packPage(sourceRoot, distRoot, path)));
  const inputs = new Set();
  const outputs = new Map();
  for (const {products, path, document, startupPath, readerDocument} of documents) {
    if(readerDocument) outputs.set(resolve(distRoot,'reader.html'),readerDocument);
    inputs.add(resolve(distRoot,relative(sourceRoot,startupPath)));
    outputs.set(path, document);
    for (const product of products) {
      for (const file of product.outputFiles) outputs.set(file.path, file.contents);
      for (const name of Object.keys(product.metafile.inputs)) {
        if (name !== '<stdin>') inputs.add(resolve(distRoot, name));
      }
    }
  }
  // Remove only the copied files whose contents are already in a bundle.
  // Images, icons and any other independently requested assets stay in place.
  for (const path of inputs) {
    if (!path.startsWith(distRoot+sep)) throw Error('Unexpected external bundle input: '+path);
    if (!outputs.has(path)) await unlink(path);
  }
  await Promise.all([...outputs].map(([path, contents]) => writeFile(path, contents)));
}
