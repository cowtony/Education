import { readdir, readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createCatalog } from './catalog.mjs';
import { makeIcon } from './icons.mjs';

export const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const dist = join(root, 'dist');

async function allFiles(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await allFiles(path));
    else if (entry.isFile()) result.push(path);
    else throw new Error('Unexpected symlink in static assets: ' + path);
  }
  return result.sort();
}

export async function build() {
  const names = (await readdir(join(root, 'collections'))).filter(name => name.endsWith('.md')).sort();
  const files = [];
  for (const name of names) files.push({ name, content: await readFile(join(root, 'collections', name), 'utf8') });
  const catalog = createCatalog(files);
  // Only this application's generated directory is ever replaced or published.
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  await cp(join(root, 'site'), dist, { recursive: true });
  await mkdir(join(dist, 'collections'), { recursive: true });
  for (const file of files) await writeFile(join(dist, 'collections', file.name), file.content);
  await writeFile(join(dist, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
  for (const size of [180, 192, 512]) await writeFile(join(dist, 'assets', 'icon-' + size + '.png'), makeIcon(size));
  await writeFile(join(dist, '.nojekyll'), '');
  const paths = (await allFiles(dist)).filter(path => !path.endsWith('/sw.js'));
  const hash = createHash('sha256');
  for (const path of paths) hash.update(relative(dist, path)).update(await readFile(path));
  const version = hash.digest('hex').slice(0, 16);
  const shell = paths.map(path => './' + relative(dist, path).split('/').map(encodeURIComponent).join('/'));
  const sw = await readFile(join(root, 'scripts', 'sw-template.js'), 'utf8');
  await writeFile(join(dist, 'sw.js'), sw.replace('__VERSION__', version).replace('__SHELL__', JSON.stringify(shell)));
  console.log('Built ' + catalog.courses.length + ' courses to ' + dist + ' (' + version + ')');
  return catalog;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await build();
