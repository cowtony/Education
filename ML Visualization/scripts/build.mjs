import { readdir, readFile, mkdir, rm, cp, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

export const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const dist = join(root, 'dist');
const authored = ['index.html','styles.css','gallery.js','public-home.js'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sensitive = /\/Users\/|\/home\/[^/]+\/|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|"sourceSnapshot"\s*:\s*\{|\bfc_[a-z0-9_]+\b|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/i;

async function files(directory) {
  const paths = [];
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const full = join(directory,entry.name);
    if (entry.isDirectory()) paths.push(...await files(full));
    else if (entry.isFile()) paths.push(full);
    else throw Error('Symlinks are not publishable: '+full);
  }
  return paths;
}

export async function audit(base = root) {
  const manifest = JSON.parse(await readFile(join(base,'export-manifest.json'),'utf8'));
  if (manifest.edition !== 'public-synthetic-lessons') throw Error('Not a public lesson export');
  const approved = Object.keys(manifest.files);
  if (approved.some(name => !name.startsWith('site/') || name.split('/').some(part => !part || part==='.' || part==='..') || name.includes('\\'))) throw Error('Invalid public allowlist path');
  const expected = [...approved,...authored.map(name=>'site/'+name)].sort();
  const actual = (await files(join(base,'site'))).map(p=>relative(base,p).split('\\').join('/')).sort();
  if (JSON.stringify(expected)!==JSON.stringify(actual)) throw Error('Unreviewed or missing files in public site');
  for (const name of actual) {
    const bytes = await readFile(join(base,name));
    if (manifest.files[name] && manifest.files[name]!==sha(bytes)) throw Error('Public export hash changed: '+name);
    if (!name.endsWith('.png') && sensitive.test(bytes.toString('utf8'))) throw Error('Sensitive content in public site: '+name);
  }
  const context = {};
  vm.runInNewContext(await readFile(join(base,'site/viewer/catalog.js'),'utf8'),context,{timeout:1000});
  const catalog = JSON.parse(JSON.stringify(context.MODEL_ATLAS_CATALOG));
  if (catalog.length!==12 || catalog.some(entry=>!entry.repo.endsWith('_demo')||!entry.path.startsWith('viewer/demos/')||entry.path.includes('..'))) throw Error('Public navigation must contain only approved lessons');
  for (const file of actual.filter(name=>name.endsWith('/model-data.js'))) {
    const context = {window:{}};
    vm.runInNewContext(await readFile(join(base,file),'utf8'),context,{timeout:1000});
    const model = context.window.MODEL_ATLAS;
    if (!catalog.some(entry=>entry.repo===model.repo) || model.sourceSnapshot) throw Error('Non-teaching model in public export');
  }
  return {files:actual,catalog};
}

export async function build() {
  const checked = await audit();
  await rm(dist,{recursive:true,force:true});
  await mkdir(dist,{recursive:true});
  await cp(join(root,'site'),dist,{recursive:true});
  await writeFile(join(dist,'.nojekyll'),'');
  console.log('Built public ML Visualization: '+checked.catalog.length+' lessons, no private model snapshots');
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) await build();
