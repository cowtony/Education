const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {attention, softmax, validateExample, prepare, project, columns, lookup} = require('./attention-math');
const {plan} = require('./attention-glyph');
const {cubicHits} = require('./edge-routing');
const directory = path.join(__dirname, 'demos/attention');
execFileSync('python3', ['-B', path.join(directory, 'reference.py'), '--check'], {stdio: 'inherit'});
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.ATTENTION_EXAMPLE));
validateExample(example);
const original = JSON.stringify(example);
assert.deepEqual(example.queries.map(q => q.token), ['a', 'dog', 'ran', 'today'],
  'Every query position has a real declared token; do not fill a stale screenshot with an invented word');
assert.deepEqual([example.projections.W_Q.length, example.projections.W_K.length, example.projections.W_V.length], [2, 2, 4]);
assert(example.projections.W_V.every(row => row.length === 4), 'Actual W_V is [4,4], not [2,4]');
function close(actual, expected) {
  if (Array.isArray(expected)) { assert.equal(actual.length, expected.length); expected.forEach((x, i) => close(actual[i], x)); }
  else assert(Math.abs(actual - expected) < 1e-12 * Math.max(1, Math.abs(expected)), `${actual} != ${expected}`);
}
for (const query of example.queries) {
  const result = attention(query.vector, example.keys, example.values);
  for (const key of Object.keys(example.referenceResults[query.id])) close(result[key], example.referenceResults[query.id][key]);
  close(result.weights.reduce((a, b) => a + b), 1);
  assert(result.weights.every(value => value > 0 && value < 1), 'All sources contribute; this is not argmax');
  assert.equal(result.context.length, example.values[0].length, 'Weighted read keeps Value width');
  assert.equal(result.context.length, 4, 'Do not infer Context width from two-dimensional Q/K');
}
const zero = attention([0, 0], example.keys, example.values);
close(zero.weights, [1 / 3, 1 / 3, 1 / 3]);
close(zero.context, example.values[0].map((_, col) => example.values.reduce((sum, row) => sum + row[col], 0) / 3));
const q = [0, 2], baseline = attention(q, example.keys, example.values);
const narrowerValues = attention(q, example.keys, example.values.map(v => v.slice(0, 2)));
assert.equal(narrowerValues.context.length, 2, 'Only changing Value width changes the weighted-sum output width');
close(narrowerValues.weights, baseline.weights);
close(attention(q, example.keys, [[2, 3], [2, 3], [2, 3]]).context, [2, 3]);
const permuted = [2, 0, 1];
close(attention(q, permuted.map(i => example.keys[i]), permuted.map(i => example.values[i])).context, baseline.context);
assert.notDeepEqual(attention(q, permuted.map(i => example.keys[i]), example.values).context, baseline.context, 'K/V position pairing matters');
const changedV = attention(q, example.keys, example.values.map(row => row.map(value => value + 2)));
close(changedV.weights, baseline.weights); close(changedV.context, baseline.context.map(value => value + 2));
close(softmax([1000, 1001, 999]).weights, softmax([0, 1, -1]).weights);
for (const args of [ [[1], example.keys, example.values], [q, example.keys, [[1, 2]]], [q, [], []], [q, [[1, 2], [1]], example.values], [[NaN, 0], example.keys, example.values] ]) {
  assert.throws(() => attention(...args));
}
assert.throws(() => validateExample({...example, tokens: ['missing']}));
assert.throws(() => validateExample({...example, initialQuery: 'missing'}));
assert.throws(() => validateExample({...example, queries: [example.queries[0], example.queries[0]]}));
assert.throws(() => validateExample({...example, queries: [{...example.queries[0], id: 1}]}));
const projected = prepare(example);
close(projected.embeddings, example.tokens.map(token => example.tokenEmbeddings[token]));
for (const item of projected.sourceFormation) close(item.input, item.embedding.map((value, i) => value + item.positionVector[i]));
for (const query of projected.queries) {
  close(query.embedding, example.tokenEmbeddings[query.token]);
  close(query.input, query.embedding.map((value, i) => value + query.positionVector[i]));
}
const embedding = lookup(example.tokenEmbeddings, 'cat');
embedding[0] = 99;
assert.notEqual(example.tokenEmbeddings.cat[0], 99, 'Lookup output does not mutate the teaching table');
assert.throws(() => lookup(example.tokenEmbeddings, 'missing'));
assert.throws(() => validateExample({...example, inputs: [[9, 0, 0], ...example.inputs.slice(1)]}));
assert.throws(() => validateExample({...example, queries: example.queries.map((q, i) => i ? q : {...q, input: [9, 0, 0]})}));
assert.throws(() => validateExample({...example, queries: example.queries.map((q, i) => i ? q : {...q, token: 'missing'})}));
assert.throws(() => validateExample({...example, tokenEmbeddings: {...example.tokenEmbeddings, cat: [0, 2]}}));
close(projected.keys, example.keys); close(projected.values, example.values);
for (const q of projected.queries) close(q.vector, example.queries.find(query => query.id === q.id).vector);
close(project([[2, 0, -1], [0, 1, -1]], [0, 0, 2]), [-2, -2]);
assert.throws(() => project([[1, 2]], [1]));
assert.throws(() => validateExample({...example, keys: [[9, 0], ...example.keys.slice(1)]}));
assert.throws(() => validateExample({...example, queries: example.queries.map((q, i) => i ? q : {...q, vector: [99, 0]})}));
assert.throws(() => validateExample({...example, projections: {...example.projections, W_V: [[1, 2]]}}));
const V = columns(example.values), K = columns(example.keys);
assert.deepEqual([V.length, V[0].length], [4, 3]); assert.deepEqual([K.length, K[0].length], [2, 3]);
close(project(V, baseline.weights), baseline.context, 'Column-vector notation V alpha is the same weighted sum');
function columnRoutes(layout) {
  for (const {index, center, read, weights} of layout.columns) {
    const query = layout.edges.find(edge => edge.kind === 'query' && edge.queryIndex === index);
    const weight = layout.edges.find(edge => edge.kind === 'weight' && edge.queryIndex === index);
    assert.equal(query.from, 'q.' + index); assert.equal(query.to, weights.id);
    assert.equal(weight.from, weights.id); assert.equal(weight.to, read.id, 'No cross-query context mixing');
    assert.equal(query.points[0].x, center); assert.equal(query.points.at(-1).x, center);
    assert.equal(weight.points[0].x, center); assert.equal(weight.points.at(-1).x, center);
    for (const [kind, to, prefix] of [['key', weights.id, 'k'], ['value', read.id, 'v']]) {
      const inputs = layout.edges.filter(edge => edge.kind === kind && edge.to === to);
      assert.equal(inputs.length, 3, 'Every query reads all three shared sources');
      assert.deepEqual(inputs.map(edge => edge.from), [0, 1, 2].map(i => prefix + '.' + i));
      assert(inputs.every(edge => edge.queryIndex === index));
    }
  }
}
const stages = ['source', 'targets', 'source-inputs', 'query-inputs',
  ...Array.from({length: 4}, (_, i) => ['read.' + i, 'weights.' + i]).flat()];
for (let mask = 0; mask < 1 << stages.length; mask++) {
  const open = stages.filter((_, i) => mask & 1 << i), layout = plan(open, mask % 4);
  const frames = [...layout.columns.flatMap(item => [item.read, item.weights]), layout.source, layout.targets, ...layout.vectors];
  assert.equal(layout.columns.length, 4);
  for (const {read, weights} of layout.columns) {
    assert.equal(read.height, open.includes(read.id) ? 280 : 190);
    assert.equal(weights.height, open.includes(weights.id) ? 385 : 200);
    assert.equal(read.y + read.height, layout.columns[0].read.y + layout.columns[0].read.height);
    assert.equal(weights.y + weights.height, layout.columns[0].weights.y + layout.columns[0].weights.height);
  }
  for (const frame of frames) assert(frame.x >= 0 && frame.y >= 0 && frame.x + frame.width <= layout.width && frame.y + frame.height < layout.height);
  for (const edge of layout.edges) {
    assert(edge.points[0].y > edge.points.at(-1).y);
    assert.equal(edge.points[0].x, edge.points[1].x);
    assert.equal(edge.points.at(-1).x, edge.points.at(-2).x, 'All forward routes dock from below');
    const obstacles = edge.parameter ? [...layout.columns.flatMap(item => [item.read, item.weights]), ...layout.vectors, ...Object.values(layout.projections)] : frames;
    for (let i = 0; i + 3 < edge.points.length; i += 3) {
      assert.equal(cubicHits(edge.points.slice(i, i + 4), obstacles), false, edge.from + ' -> ' + edge.to);
    }
  }
  assert.equal(layout.edges.length, 52);
  for (let i = 0; i < 3; i++) {
    for (const [from, to, kind, parameter] of [
      [`x.${i}`, `W_K.use.${i}`, 'projection-input', 'W_K'], [`W_K.use.${i}`, `k.${i}`, 'projection-output', 'W_K'],
      [`x.${i}`, `W_V.use.${i}`, 'projection-input', 'W_V'], [`W_V.use.${i}`, `v.${i}`, 'projection-output', 'W_V'],
    ]) {
      const edge = layout.edges.find(edge => edge.from === from && edge.to === to);
      assert(edge); assert.equal(edge.kind, kind); assert.equal(edge.parameter, parameter);
    }
  }
  assert.equal(layout.edges.filter(edge => edge.kind === 'query').length, 4);
  assert.equal(layout.edges.filter(edge => edge.kind === 'weight').length, 4);
  columnRoutes(layout);
  assert.equal(layout.edges.filter(edge => edge.parameter === 'W_Q').length, 8);
  assert.equal(layout.uses.length, 10);
  for (const [parameter, count] of [['W_K', 3], ['W_V', 3], ['W_Q', 4]]) {
    const grid = layout.projections[parameter];
    const uses = layout.uses.filter(use => use.parameter === parameter);
    assert.equal(uses.length, count);
    for (const use of uses) {
      assert.equal(use.entry.y,grid.y+grid.height+20,'Inputs meet outside the whole W grid');
      assert.equal(use.exit.y,grid.y-20,'Outputs fan out outside the whole W grid');
      assert.equal(use.entry.x,grid.x+grid.width/2);
      assert.equal(use.exit.x, use.entry.x);
      const input = layout.edges.find(edge => edge.to === use.id), output = layout.edges.find(edge => edge.from === use.id);
      assert.equal(input.parameter, parameter); assert.equal(output.parameter, parameter);
      assert.equal(input.points.at(-1).y, use.entry.y + 3);
      assert.equal(output.points[0].y, use.exit.y - 3);
    }
  }
}
const initial = plan();
for (let i = 0; i < 4; i++) {
  const {queryIndex, ...layout} = plan([], i), {queryIndex: ignored, ...expected} = initial;
  assert.deepEqual(layout, expected, 'Query highlighting must not change topology or positions');
}
const mixed = structuredClone(initial);
mixed.edges.find(edge => edge.from === 'weights.1' && edge.kind === 'weight').to = 'read.0';
assert.throws(() => columnRoutes(mixed), 'Reject routing two query weight columns to one context');
assert.throws(() => plan([], 4)); assert.throws(() => plan([], -1));
assert.equal(JSON.stringify(example), original);
assert(!/\p{Script=Han}/u.test(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')));
console.log('PASS attention: four independent contexts, shared K/V fan-out, Python values, independent input groups, 4096 disclosure layouts and cross-query negative control');
