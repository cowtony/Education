import { createHash } from 'node:crypto';
import { readdir, readFile, mkdir, rm, cp, writeFile, lstat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const dist = join(root, 'dist');
const sensitive = /\/Users\/|\/home\/[^/]+\/|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|"sourceSnapshot"\s*:\s*\{|\bfc_[a-z0-9_]+\b|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/i;

async function files(directory) {
  const paths = [];
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    if (['.DS_Store','__pycache__'].includes(entry.name)) continue;
    const full = join(directory,entry.name);
    if (entry.isDirectory()) paths.push(...await files(full));
    else if (entry.isFile()) paths.push(full);
    else throw Error('Symlinks are not publishable: '+full);
  }
  return paths;
}

export async function audit(base = root) {
  if ((await lstat(join(base,'site'))).isSymbolicLink()) throw Error('Site cannot be a symlink');
  const manifest = JSON.parse(await readFile(join(base,'site-manifest.json'),'utf8'));
  if (manifest.edition !== 'ml-visualization-concepts' || !Array.isArray(manifest.files)) throw Error('Not an independent concept project');
  const approved = manifest.files;
  if (new Set(approved).size !== approved.length || approved.some(name=>!name.startsWith('site/') ||
      name.split('/').some(part=>!part||part==='.'||part==='..') || name.includes('\\'))) throw Error('Invalid public allowlist path');
  const actual = (await files(join(base,'site'))).map(p=>relative(base,p).split('\\').join('/')).sort();
  if (JSON.stringify(approved.slice().sort())!==JSON.stringify(actual)) throw Error('Unreviewed or missing files in public site');
  for (const name of actual) {
    const bytes = await readFile(join(base,name));
    if (!name.endsWith('.png') && sensitive.test(bytes.toString('utf8'))) throw Error('Sensitive content in public site: '+name);
  }
  const lessons = JSON.parse(await readFile(join(base,'site/lessons.json'),'utf8'));
  const ids = new Set(), catalog = new Map();
  if (!Array.isArray(lessons) || !lessons.length) throw Error('Concept lessons are required');
  for (const lesson of lessons) {
    if (!/^[a-z][a-z0-9-]*$/.test(lesson.id) || ids.has(lesson.id) || !/^[a-z][a-z0-9_]*_demo$/.test(lesson.repo) ||
        ![lesson.label,lesson.focus].every(v=>typeof v==='string'&&v.trim()) ||
        !/^viewer\/demos\/[a-z0-9/-]+\/index\.html(?:#[a-z0-9-]+)?$/.test(lesson.path) ||
        !/^previews\/[a-z0-9-]+\.png$/.test(lesson.image)) throw Error('Invalid concept entry');
    ids.add(lesson.id);
    if (!approved.includes('site/'+lesson.path.split('#')[0]) || !approved.includes('site/'+lesson.image)) throw Error('Missing lesson or preview');
    const entry = {repo:lesson.repo,label:lesson.label,path:lesson.path.split('#')[0]};
    if (catalog.has(lesson.repo) && catalog.get(lesson.repo).path!==entry.path) throw Error('One lesson identity has conflicting pages');
    if (!catalog.has(lesson.repo)) catalog.set(lesson.repo,entry);
  }
  for (const file of actual.filter(name=>name.endsWith('/model-data.js'))) {
    const context = {window:{}};
    vm.runInNewContext(await readFile(join(base,file),'utf8'),context,{timeout:1000});
    const model = context.window.MODEL_ATLAS;
    if (!catalog.has(model.repo) || model.sourceSnapshot) throw Error('Non-teaching model in concept project');
  }
  return {files:actual,catalog:[...catalog.values()],lessons};
}

export async function generateCatalog(base = root, checked) {
  checked ||= await audit(base);
  const catalog = '/* Generated from this project\'s lessons.json. */\n(function(root){\nconst catalog = '+JSON.stringify(checked.catalog,null,2)+
    ';\nif(typeof module===\'object\'&&module.exports)module.exports=catalog;\nelse root.MODEL_ATLAS_CATALOG=catalog;\n})(globalThis);\n';
  await writeFile(join(base,'site/viewer/catalog.js'),catalog);
  await writeFile(join(base,'site/lessons.js'),'window.ML_LESSONS = '+JSON.stringify(checked.lessons,null,2)+';\n');
}

export async function build() {
  const checked = await audit();
  await generateCatalog(root,checked);
  await rm(dist,{recursive:true,force:true});
  await mkdir(dist,{recursive:true});
  const hashes = new Map();
  for (const file of checked.files) {
    if (file.endsWith('.js') || file.endsWith('.css')) {
      const digest = createHash('sha256').update(await readFile(join(root,file))).digest('hex').slice(0,8);
      hashes.set(file, digest);
    }
  }
  const stampHtml = (file, html) => html.replace(/((?:src|href)=")([^"?#]+\.(?:js|css))(?:\?[^"]*)?(")/g, (full, prefix, url, suffix) => {
    if (/^(?:https?:|\/\/)/.test(url)) return full;
    const resolved = relative(root, resolve(dirname(join(root,file)), url)).split('\\').join('/');
    const digest = hashes.get(resolved);
    return digest ? prefix + url + '?v=' + digest + suffix : full;
  });
  // Copy approved files, not unrelated content or Python/Finder caches.
  for (const file of checked.files) {
    const target = join(dist,file.slice('site/'.length));
    await mkdir(dirname(target),{recursive:true});
    if (file.endsWith('.html')) await writeFile(target, stampHtml(file, await readFile(join(root,file),'utf8')));
    else await cp(join(root,file),target);
  }
  await writeFile(join(dist,'.nojekyll'),'');
  console.log('Built ML Visualization: '+checked.catalog.length+' independently maintained concept lessons');
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) await build();
