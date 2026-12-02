const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {validateCatalog, validateModel} = require('./schema');

function readRawModel(directory) {
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(path.join(directory, 'model-data.js'), 'utf8'), context, {timeout: 1000});
  return context.window.MODEL_ATLAS;
}
function readModel(directory) {
  return require('./model-components').expand(readRawModel(directory));
}
function directories(args) {
  if (args.length) return args.map(dir => path.resolve(dir));
  return validateCatalog(require('./catalog')).filter(entry => entry.type !== 'lesson').map(entry => path.dirname(path.resolve(__dirname, '..', entry.path)));
}
function validateDirectory(directory, {sourceRoot} = {}) {
  const model = readModel(directory), result = validateModel(model);
  const sourceDirectory = sourceRoot ? path.resolve(sourceRoot) : path.resolve(directory, '..');
  let snapshot;
  if (model.sourceSnapshot) {
    snapshot = JSON.parse(fs.readFileSync(path.join(directory, 'snapshot.json'), 'utf8'));
    const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(directory, 'model-data.js'))).digest('hex');
    if (snapshot.kind !== 'model-atlas-source-snapshot' || snapshot.repo !== model.repo || snapshot.sourcesIncluded !== false ||
        snapshot.modelSha256 !== digest || !Array.isArray(snapshot.sourceFiles)) throw new Error('Invalid snapshot manifest or diagram digest');
    const seen = new Set();
    for (const file of snapshot.sourceFiles) {
      if (!file || typeof file.path !== 'string' || path.isAbsolute(file.path) || file.path.split(/[\\/]/).includes('..') ||
          seen.has(file.path) || !/^[a-f0-9]{64}$/.test(file.sha256) || !Number.isInteger(file.lines) || file.lines < 1) throw new Error('Invalid snapshot source fingerprint');
      seen.add(file.path);
    }
  }
  for (const node of result.nodes.values()) {
    for (const source of node.sources) {
      if (snapshot) {
        const file = snapshot.sourceFiles.find(file => file.path === source.p);
        const lastLine = Math.max(...source.lines.match(/\d+/g).map(Number));
        if (!file || lastLine > file.lines) throw new Error('Source reference absent from snapshot fingerprints: ' + source.p);
      } else if (!fs.existsSync(path.resolve(sourceDirectory, source.p))) throw new Error('Source not found: ' + source.p);
    }
  }
  if (!fs.existsSync(path.join(directory, 'index.html'))) throw new Error('Missing index.html: ' + directory);
  return {model, ...result, sourceMode: snapshot ? 'snapshot-fingerprints-only' : 'local-source-files',
    sourceRoot: snapshot ? null : sourceDirectory};
}
if (require.main === module) {
  try {
    const args = process.argv.slice(2), index = args.indexOf('--source-root');
    let sourceRoot;
    if (index !== -1) {
      if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error('--source-root needs a checkout directory');
      sourceRoot = args[index + 1]; args.splice(index, 2);
    }
    for (const directory of directories(args)) {
      const {model, nodeCount, sourceMode} = validateDirectory(directory, {sourceRoot});
      console.log(`PASS ${model.repo}: ${nodeCount} nodes, valid hierarchy/edges; ${sourceMode}`);
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {readModel, readRawModel, directories, validateDirectory};
