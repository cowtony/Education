const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {compute} = require('./transformer-math');
const {fromStreams} = require('./multihead-math');
const {softmax, positionEncoding} = require('./attention-math');
const {plan} = require('./transformer-glyph');
const {cubicHits} = require('./edge-routing');
const directory = path.join(__dirname, 'demos/transformer');
execFileSync('python3', ['-B', path.join(directory, 'reference.py'), '--check'], {stdio: 'inherit'});
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.ATTENTION_EXAMPLE)), original = JSON.stringify(example);
function close(actual, expected) {
  if (typeof expected === 'boolean' || typeof expected === 'string') {
    assert.equal(actual, expected);
  } else if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length); expected.forEach((x, i) => close(actual[i], x));
  } else if (expected && typeof expected === 'object') {
    for (const key of Object.keys(expected)) close(actual[key], expected[key]);
  } else assert(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}
const result = compute(example);
close(result, example.referenceResults);
const allIds = [example.encoder.attention, example.decoder.selfAttention, example.decoder.crossAttention]
  .flatMap(p => [...p.heads.flatMap(h => Object.values(h.projections).map(w => w.id)), p.outputProjection.id]);
assert.equal(new Set(allIds).size, 21);
close(softmax([0, 100000, 2], [true, false, false]).weights, [1, 0, 0]);
assert.throws(() => softmax([0, 1], [false, false]), /allow/);
assert.throws(() => softmax([0, 1], [true]), /mask/);
assert.throws(() => softmax([0, 1], [1, 0]), /mask/);
for (const head of result.masked.heads) for (const [j, read] of head.reads.entries()) {
  close(read.weights.reduce((a, b) => a + b, 0), 1);
  for (let i = 0; i < 3; i++) {
    assert.equal(head.allowed[j][i], i <= j);
    if (i > j) {
      assert.equal(read.weights[i], 0);
      close(read.contributions[i], [0, 0]);
    } else assert(read.weights[i] > 0);
  }
}
for (const head of result.cross.heads) {
  assert(head.allowed.flat().every(Boolean), 'Cross-Attention is not target-causal');
  assert(head.reads.every(read => read.weights.every(x => x > 0)));
}
close(result.cross.inputs, result.hidden1);
close(result.cross.memory, result.source.outputs);
assert.notDeepEqual(result.cross.inputs, result.inputs, 'Queries consume decoder hidden state, not fresh embedding + position');
assert.notDeepEqual(result.cross.memory, result.source.inputs, 'Keys/Values consume final encoder memory');
for (let i = 0; i < 3; i++) {
  close(result.inputs[i], result.embeddings[i].map((x, d) => x + positionEncoding(i, 4)[d]));
  close(result.residual1[i], result.inputs[i].map((x, d) => x + result.masked.outputs[i][d]));
  close(result.residual2[i], result.hidden1[i].map((x, d) => x + result.cross.outputs[i][d]));
  close(result.residual3[i], result.hidden2[i].map((x, d) => x + result.ffn[i].output[d]));
  close(result.probabilities[i].reduce((a, b) => a + b, 0), 1);
  assert.equal(result.probabilities[i].length, example.outputVocabulary.length);
}
const future = structuredClone(example);
future.decoder.embeddingTable['17'][0] += 10;
const changed = compute(future);
close(changed.source.outputs, result.source.outputs);
for (const id of ['inputs', 'hidden1', 'hidden2', 'outputs', 'logits', 'probabilities']) {
  close(changed[id].slice(0, 2), result[id].slice(0, 2), 'No future-target leakage');
}
assert.notDeepEqual(changed.outputs[2], result.outputs[2], 'The changed token can affect its own output');
const permuted = [2, 0, 1];
const reordered = fromStreams(example.decoder.crossAttention, result.hidden1, permuted.map(i => result.source.outputs[i]));
close(reordered.outputs, result.cross.outputs, 'All-source weighted reads survive paired memory permutation');
const sourceChanged = structuredClone(example); sourceChanged.encoder.embeddingTable['23'][0] += 3;
const otherSource = compute(sourceChanged);
close(otherSource.masked.outputs, result.masked.outputs, 'Source changes do not change decoder masked self-attention');
assert.notDeepEqual(otherSource.cross.outputs, result.cross.outputs, 'Encoder memory reaches the decoder');
assert.notDeepEqual(otherSource.outputs, result.outputs);
const zeroCross = structuredClone(example);
zeroCross.decoder.crossAttention.outputProjection.values = Array.from({length: 4}, () => Array(4).fill(0));
const noCross = compute(zeroCross);
close(noCross.residual2, noCross.hidden1, 'Cross residual uses H1, not raw target T');
const zeroFfn = structuredClone(example);
zeroFfn.decoder.ffn.W2 = Array.from({length: 4}, () => Array(8).fill(0)); zeroFfn.decoder.ffn.b2 = [0, 0, 0, 0];
const noFfn = compute(zeroFfn);
close(noFfn.residual3, noFfn.hidden2, 'Final residual uses H2');
assert.throws(() => compute({...example, decoder: {...example.decoder, causal: false}}), /causal/);
assert.throws(() => compute({...example, decoder: {...example.decoder, normOrder: 'pre'}}), /Post-Norm/);
const tied = structuredClone(example);
tied.decoder.crossAttention.heads[0].projections.Q.id = tied.decoder.selfAttention.heads[0].projections.Q.id;
assert.throws(() => compute(tied), /independent parameter/);
const wrongPrefix = structuredClone(example); wrongPrefix.decoder.tokens[0].word = 'a';
assert.throws(() => compute(wrongPrefix), /BOS/);
const wrongOrder = structuredClone(example); wrongOrder.decoder.positions = [2, 1, 0];
assert.throws(() => compute(wrongOrder), /ordered/);
const badHead = structuredClone(example); badHead.readout.weight[0].pop();
assert.throws(() => compute(badHead), /Vocabulary head/);
const stages = plan().stages.map(x => x.id);
for (let mask = 0; mask < 1 << stages.length; mask++) {
  const p = plan(stages.filter((_, i) => mask & 1 << i));
  assert.equal(p.stages.length, 14); assert.equal(p.edges.length, 18);
  for (const s of p.stages) assert(s.x >= 0 && s.y >= 0 && s.x + s.width < p.width && s.y + s.height < p.height);
  for (const edge of p.edges) {
    if (edge.kind === 'main') {
      assert(edge.points[0].y > edge.points.at(-1).y);
      assert.equal(edge.points[0].x, edge.points[1].x);
      assert.equal(edge.points.at(-1).x, edge.points.at(-2).x);
    } else {
      assert.equal(edge.points[0].y, edge.points[1].y);
      assert.equal(edge.points.at(-1).y, edge.points.at(-2).y);
    }
    for (let i = 0; i + 3 < edge.points.length; i += 3) {
      assert.equal(cubicHits(edge.points.slice(i, i + 4), p.stages), false, edge.from + ' -> ' + edge.to);
    }
  }
  assert.deepEqual(p.edges.filter(e => e.kind === 'residual').map(e => [e.from, e.to]), [
    ['enc.input', 'enc.norm1'], ['enc.norm1', 'enc.norm2'], ['dec.input', 'dec.norm1'],
    ['dec.norm1', 'dec.norm2'], ['dec.norm2', 'dec.norm3'],
  ]);
  assert.deepEqual(p.edges.filter(e => e.kind === 'memory').map(e => [e.from, e.to, e.role]),
    [['enc.norm2', 'dec.cross', 'K,V']]);
  assert(p.edges.some(e => e.kind === 'main' && e.from === 'dec.norm1' && e.to === 'dec.cross'));
}
assert.equal(JSON.stringify(example), original);
assert(!/\p{Script=Han}/u.test(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')));
console.log('PASS Transformer: Python forward parity, causal no-future leakage, correct hidden-state Q/K/V, independent parameters, exact five residuals, vocabulary Softmax, 16384 layouts');
