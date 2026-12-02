const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {attention, validateExample, columns, project} = require('./attention-math');
const {plan} = require('./attention-glyph');
const {cubicHits} = require('./edge-routing');
const directory = path.join(__dirname, 'demos/self-attention');
execFileSync('python3', ['-B', path.join(directory, 'reference.py'), '--check'], {stdio: 'inherit'});
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.ATTENTION_EXAMPLE));
const original = JSON.stringify(example), prepared = validateExample(example);
function close(actual, expected) {
  if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length);
    expected.forEach((x, i) => close(actual[i], x));
  } else assert(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}
assert.equal(example.mode, 'self');
assert.equal(example.queries.length, example.inputs.length);
for (const [i, query] of prepared.queries.entries()) {
  assert.equal(query.token, example.tokens[i]);
  close(query.input, prepared.inputs[i]);
  close(query.vector, project(example.projections.W_Q, prepared.inputs[i]));
  const result = attention(query.vector, prepared.keys, prepared.values);
  for (const key of Object.keys(example.referenceResults[query.id])) close(result[key], example.referenceResults[query.id][key]);
  assert(result.weights.every(weight => weight > 0), 'Unmasked query reads itself and every other position');
  close(result.weights.reduce((a, b) => a + b), 1);
  assert.equal(result.context.length, 4);
}
assert.notDeepEqual(prepared.queries[0].vector, prepared.keys[0], 'Same x does not mean identical Q and K');
const Q = columns(prepared.queries.map(query => query.vector)), K = columns(prepared.keys), V = columns(prepared.values);
assert.deepEqual([Q.length, Q[0].length], [2, 3]);
assert.deepEqual([K.length, K[0].length], [2, 3]);
assert.deepEqual([V.length, V[0].length], [4, 3]);
const permuted = [2, 0, 1];
for (const oldIndex of permuted) {
  const result = attention(prepared.queries[oldIndex].vector, permuted.map(i => prepared.keys[i]), permuted.map(i => prepared.values[i]));
  close(result.context, example.referenceResults[prepared.queries[oldIndex].id].context);
  close(result.weights, permuted.map(i => example.referenceResults[prepared.queries[oldIndex].id].weights[i]));
}
assert.throws(() => validateExample({...example, queries: [example.queries[1], example.queries[0], example.queries[2]]}),
  /same input sequence/, 'Reject reordered query inputs even if their token lookups and projections are valid');
assert.throws(() => validateExample({...example, queries: example.queries.slice(0, 2)}), /same input sequence/);
assert.throws(() => validateExample({...example, mode: 'unknown'}), /Unknown attention mode/);
const stages = ['projections', 'source-inputs', ...[0, 1, 2].flatMap(i => ['read.' + i, 'weights.' + i])];
for (let mask = 0; mask < 1 << stages.length; mask++) {
  const open = stages.filter((_, i) => mask & 1 << i), p = plan(open, mask % 3, {mode: 'self'});
  assert.equal(p.queryInputs, null, 'Self-attention has no second input sequence');
  assert.equal(p.columns.length, 3);
  assert.equal(p.source, p.targets, 'All projections belong to one logical group');
  assert.equal(p.vectors.filter(item => item.role === 'input').length, 3, 'Draw X only once');
  assert.equal(p.vectors.filter(item => item.role === 'query-input').length, 0);
  assert.equal(p.edges.length, 42);
  const frames = [...p.columns.flatMap(item => [item.read, item.weights]), ...p.vectors, ...Object.values(p.projections)];
  for (const frame of frames) {
    assert(frame.x >= 0 && frame.y >= 0 && frame.x + frame.width <= p.width && frame.y + frame.height < p.height);
  }
  for (const edge of p.edges) {
    assert(edge.points[0].y > edge.points.at(-1).y);
    assert.equal(edge.points[0].x, edge.points[1].x);
    assert.equal(edge.points.at(-1).x, edge.points.at(-2).x);
    for (let i = 0; i + 3 < edge.points.length; i += 3) {
      assert.equal(cubicHits(edge.points.slice(i, i + 4), frames), false, edge.from + ' -> ' + edge.to);
    }
  }
  for (let i = 0; i < 3; i++) {
    for (const parameter of ['W_K', 'W_V', 'W_Q']) {
      const use = p.uses.find(use => use.parameter === parameter && use.id.endsWith('.' + i));
      assert(use, 'All three W matrices process this same input position');
      const grid = p.projections[parameter];
      const input = p.edges.find(edge => edge.to === use.id);
      assert.equal(input.from, 'x.' + i, 'Q/K/V all come from the same x node');
      assert.equal(use.entry.y,grid.y+grid.height+20);
      assert.equal(use.exit.y,grid.y-20);
      assert.equal(use.entry.x,grid.x+grid.width/2);
    }
    const q = p.edges.find(edge => edge.kind === 'query' && edge.queryIndex === i);
    assert.equal(q.from, 'q.' + i); assert.equal(q.to, 'weights.' + i);
    const w = p.edges.find(edge => edge.kind === 'weight' && edge.queryIndex === i);
    assert.equal(w.from, 'weights.' + i); assert.equal(w.to, 'read.' + i);
    for (const kind of ['key', 'value']) assert.equal(p.edges.filter(edge => edge.kind === kind && edge.queryIndex === i).length, 3);
  }
}
const baseline = plan([], 0, {mode: 'self'});
for (let i = 1; i < 3; i++) {
  const {queryIndex, ...p} = plan([], i, {mode: 'self'}), {queryIndex: ignored, ...expected} = baseline;
  assert.deepEqual(p, expected, 'Highlighting changes neither topology nor geometry');
}
assert.throws(() => plan([], 3, {mode: 'self'}));
assert.equal(JSON.stringify(example), original);
assert(!/\p{Script=Han}/u.test(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')));
console.log('PASS self-attention: same-X provenance, independent W_Q/K/V, Python results, all-source reads, 256 grouped disclosure layouts and reordered-query negative controls');
