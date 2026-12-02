const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {compute, sigmoid} = require('./din-math');
const {plan} = require('./din-glyph');
const {cubicHits} = require('./edge-routing');
const directory = path.join(__dirname, 'demos/din'), context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.DIN_EXAMPLE)), original = JSON.stringify(example);
assert.deepEqual([example.embeddings.length, example.embeddings[0].length, example.history.length], [6, 2, 4],
  'Every displayed fixture shape/count must match the declared reference');
assert.deepEqual([example.unit.W1.length, example.unit.W1[0].length, example.head.W1.length, example.head.W1[0].length], [2, 8, 3, 4]);
const reference = JSON.parse(execFileSync('python3', ['-B', path.join(directory, 'reference.py')], {encoding: 'utf8'}));
function close(actual, expected) {
  if (Array.isArray(expected)) { assert.equal(actual.length, expected.length); expected.forEach((x, i) => close(actual[i], x)); }
  else if (expected && typeof expected === 'object') for (const key of Object.keys(expected)) close(actual[key], expected[key]);
  else assert(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}
for (const id of example.candidates) {
  const r = compute(example, id);
  close(r, reference[id]); close(example.reference[id], reference[id]);
  assert(Math.abs(r.weightSum - 1) > .1, 'DIN paper pooling must not be silently normalized');
  r.uses.forEach((use, i) => {
    close(use.features, [...r.q, ...r.history[i], ...r.q.map((q, d) => q - r.history[i][d]), ...r.q.map((q, d) => q * r.history[i][d])]);
    close(use.contribution, r.history[i].map(x => x * r.weights[i]));
  });
  close(r.joined, [...r.interest, ...r.q]);
  assert(r.probability > 0 && r.probability < 1);
  assert.notDeepEqual(r.interest, r.history.reduce((sum, h) => sum.map((x, d) => x + h[d]), [0, 0]));
  const order = [2, 0, 3, 1], permuted = compute({...example, history: order.map(i => example.history[i])}, id);
  close(permuted.weights, order.map(i => r.weights[i])); close(permuted.interest, r.interest); close(permuted.probability, r.probability);
  const masked = compute(example, id, {validMask: [true, false, true, false]});
  assert.equal(masked.weights[1], 0); close(masked.uses[3].contribution, [0, 0]);
  close(compute(example, id, {validMask: [false, false, false, false]}).interest, [0, 0]);
}
const shoes = compute(example, 4), coffee = compute(example, 5);
assert(shoes.weights[0] > coffee.weights[0] && coffee.weights[2] > shoes.weights[2]);
assert.notDeepEqual(shoes.interest, coffee.interest);
close(shoes.history, coffee.history);
const negative = structuredClone(example); negative.unit.b2[0] = -5;
assert(compute(negative, 4).weights.every(x => x < 0), 'Linear DIN weights need not be positive');
assert.throws(() => compute(example, 6), /Unknown candidate/);
assert.throws(() => compute({...example, history: [99]}, 4), /Unknown item ID/);
assert.throws(() => compute({...example, history: []}, 4));
assert.throws(() => compute(example, 4, {validMask: [1, 1, 1, 1]}));
assert.throws(() => compute(example, 4, {validMask: [true]}));
const wrong = structuredClone(example); wrong.unit.W1[0].pop();
assert.throws(() => compute(wrong, 4), /dense row/);
assert.equal(sigmoid(1000), 1); assert.equal(sigmoid(-1000), 0);
const names = ['prediction', 'concat', 'pool', 'unit', 'embeddings'];
for (let mask = 0; mask < 32; mask++) {
  const p = plan(names.filter((_, i) => mask & 1 << i)), boxes = [...p.stages, p.history, p.candidate];
  assert.equal(p.edges.length, 12);
  for (const box of boxes) assert(box.x >= 0 && box.y >= 0 && box.x + box.width < p.width && box.y + box.height < p.height);
  for (const e of p.edges) {
    assert(e.points[0].y >= e.points.at(-1).y, 'Forward computations flow upward');
    for (let i = 0; i + 3 < e.points.length; i += 3) {
      assert.equal(cubicHits(e.points.slice(i, i + 4), boxes), false, e.from + ' -> ' + e.to + ' crosses a block');
    }
  }
  assert(p.edges.some(e => e.from === 'history' && e.to === 'pool'), 'Values bypass the matching network');
  assert(p.edges.some(e => e.from === 'candidate' && e.to === 'concat'), 'Candidate has an explicit head input');
}
assert.equal(JSON.stringify(example), original);
console.log('PASS DIN: Python parity, unnormalized candidate-dependent pooling, concat, immutable parameters, negative/masked controls and 32 disclosure layouts');
