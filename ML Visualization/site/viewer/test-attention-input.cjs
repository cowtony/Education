const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {prepare, validateExample, positionEncoding} = require('./attention-math');
const {plan} = require('./attention-glyph');
const {cubicHits} = require('./edge-routing');
function read(name) {
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'demos', name, 'example-data.js'), 'utf8'), context);
  return JSON.parse(JSON.stringify(context.window.ATTENTION_EXAMPLE));
}
assert.deepEqual(positionEncoding(0, 4), [0, 1, 0, 1]);
assert.deepEqual(positionEncoding(1, 4), [Math.sin(1), Math.cos(1), Math.sin(.01), Math.cos(.01)]);
for (const position of [0, 1, 2, 100, 10000]) {
  const vector = positionEncoding(position, 4);
  assert(Math.abs(vector[0] ** 2 + vector[1] ** 2 - 1) < 1e-12);
  assert(Math.abs(vector[2] ** 2 + vector[3] ** 2 - 1) < 1e-12);
}
for (const args of [[-1, 4], [.5, 4], [0, 3], [0, 0], [0, 4, 1], [0, 4, Infinity]]) {
  assert.throws(() => positionEncoding(...args));
}
for (const name of ['attention', 'self-attention']) {
  const example = read(name), original = JSON.stringify(example), self = example.mode === 'self', prepared = validateExample(example);
  for (const input of [...prepared.sourceFormation, ...prepared.queries]) {
    assert.equal(input.embedding.length, 4);
    assert.equal(input.tokenId, example.tokenIds[input.token]);
    assert.deepEqual(input.positionVector, positionEncoding(input.position, 4, 10000));
    assert.deepEqual(input.input, input.embedding.map((x, dim) => x + input.positionVector[dim]));
    assert.notDeepEqual(input.input, input.embedding.map((x, dim) => x + 2 * input.positionVector[dim]), 'Never add positions twice');
  }
  const queryChanged = structuredClone(example);
  queryChanged.inputEncoding.queryPositions[0] = 7;
  if (self) assert.throws(() => validateExample(queryChanged), /same input sequence/);
  else {
    const next = prepare(queryChanged);
    assert.deepEqual(next.inputs, prepared.inputs); assert.deepEqual(next.keys, prepared.keys); assert.deepEqual(next.values, prepared.values);
    assert.notDeepEqual(next.queries[0].vector, prepared.queries[0].vector);
    assert.deepEqual(next.queries.slice(1), prepared.queries.slice(1));
    assert.equal(prepared.queries[0].position, 0, 'Query position zero is not offset by source length');
    const sourceChanged = structuredClone(example); sourceChanged.inputEncoding.sourcePositions[0] = 7;
    const changed = prepare(sourceChanged);
    assert.deepEqual(changed.queries, prepared.queries);
    assert.notDeepEqual(changed.keys[0], prepared.keys[0]); assert.notDeepEqual(changed.values[0], prepared.values[0]);
  }
  const missingId = structuredClone(example); delete missingId.tokenIds.the;
  assert.throws(() => validateExample(missingId), /token ID/);
  const wrongId = structuredClone(example); wrongId.tokenIds.the = wrongId.tokenIds.cat;
  assert.throws(() => validateExample(wrongId), /Token ID lookup/);
  const missingRow = structuredClone(example); delete missingRow.embeddingTable['11'];
  assert.throws(() => validateExample(missingRow), /Missing finite/);
  const invalid = structuredClone(example); invalid.inputEncoding.sourcePositions[0] = -1;
  assert.throws(() => validateExample(invalid));
  const unsupported = structuredClone(example); unsupported.inputEncoding.type = 'already-encoded-hidden-state';
  assert.throws(() => validateExample(unsupported), /input formation/);
  const base = [...[0, 1, 2, ...(self ? [] : [3])].flatMap(i => ['read.' + i, 'weights.' + i]), ...(self ? ['projections'] : ['source', 'targets'])];
  const inputStates = self ? [[], ['source-inputs']] :
    [[], ['source-inputs'], ['query-inputs'], ['source-inputs', 'query-inputs']];
  for (const inputState of inputStates) for (const baseOpen of [[], base]) {
    const open = [...baseOpen, ...inputState];
    const p = plan(open, 1, {mode: self ? 'self' : 'cross'});
    const inputs = p.vectors.filter(item => ['input', 'query-input'].includes(item.role));
    const frames = [...p.columns.flatMap(column => [column.read, column.weights]), ...p.vectors, ...Object.values(p.projections)];
    for (const input of inputs) {
      assert.equal(input.dimension, 4);
      const expanded = inputState.includes(input.role === 'query-input' ? 'query-inputs' : 'source-inputs');
      assert.equal(input.width, expanded ? 340 : 128, 'Each input belongs to its own group disclosure');
      assert.equal(input.height, expanded ? 410 : 182);
      assert(input.x >= 0 && input.y >= 0 && input.x + input.width < p.width && input.y + input.height < p.height);
    }
    for (const [i, a] of inputs.entries()) for (const b of inputs.slice(i + 1)) {
      assert(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, 'Grouped input details cannot overlap');
    }
    if (!self) assert(p.sourceInputs.x + p.sourceInputs.width < p.queryInputs.x, 'Separate source and query input envelopes');
    for (const edge of p.edges) for (let i = 0; i + 3 < edge.points.length; i += 3) {
      assert.equal(cubicHits(edge.points.slice(i, i + 4), frames), false, open.join(',') + ': ' + edge.from + ' -> ' + edge.to);
    }
  }
  assert.equal(JSON.stringify(example), original);
}
console.log('PASS input formation: per-group disclosure, separate source/query states, sinusoidal frequencies, e+p once, independent cross positions, stable data and layouts');
