const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {compute, layerNorm, feedForward, addColumns} = require('./encoder-math');
const {plan} = require('./encoder-glyph');
const {cubicHits} = require('./edge-routing');
const directory = path.join(__dirname, 'demos/transformer-encoder');
execFileSync('python3', ['-B', path.join(directory, 'reference.py'), '--check'], {stdio: 'inherit'});
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.ATTENTION_EXAMPLE)), original = JSON.stringify(example);
function close(actual, expected) {
  if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length); expected.forEach((x, i) => close(actual[i], x));
  } else if (expected && typeof expected === 'object') {
    for (const key of Object.keys(expected)) close(actual[key], expected[key]);
  } else assert(Math.abs(actual - expected) <= 1e-12, `${actual} != ${expected}`);
}
const actual = compute(example), reference = example.referenceResults;
for (const key of ['embeddings', 'positional', 'inputs', 'residual1', 'norm1', 'hidden', 'ffn', 'residual2', 'norm2', 'outputs']) {
  close(actual[key], reference[key]);
}
close(actual.attended.outputs, reference.attended);
close(actual.attended.concatenated, reference.concatenated);
for (const [index, head] of actual.attended.heads.entries()) close(head, reference.heads[index]);
assert.deepEqual(actual.embeddings[0], actual.embeddings[2]);
assert.notDeepEqual(actual.inputs[0], actual.inputs[2]);
assert.notDeepEqual(actual.outputs[0], actual.outputs[2]);
for (let position = 0; position < 3; position++) {
  for (let dim = 0; dim < 4; dim++) {
    close(actual.residual1[position][dim], actual.inputs[position][dim] + actual.attended.outputs[position][dim]);
    close(actual.residual2[position][dim], actual.hidden[position][dim] + actual.ffn[position].output[dim]);
    close(actual.norm1[position].output[dim], actual.norm1[position].normalized[dim] * example.norm1.gamma[dim] + example.norm1.beta[dim]);
  }
  assert.equal(actual.ffn[position].hidden.length, 8);
  assert.equal(actual.ffn[position].activated.length, 8);
  assert.equal(actual.ffn[position].output.length, 4);
  assert(actual.ffn[position].activated.every(x => x >= 0));
  close(actual.ffn[position].activated, actual.ffn[position].hidden.map(x => Math.max(0, x)));
}
assert(actual.ffn.some(item => item.hidden.some(x => x < 0)), 'Example demonstrates actual ReLU zeros');
const identity = {gamma: [1, 1, 1, 1], beta: [0, 0, 0, 0], epsilon: .00001};
const norm = layerNorm([1, 2, 3, 4], identity);
close(norm.mean, 2.5); close(norm.variance, 1.25);
assert.notEqual(norm.variance, 5 / 3, 'LayerNorm uses population, not unbiased sample variance');
close(norm.normalized.reduce((sum, value) => sum + value, 0), 0);
const constant = layerNorm([3, 3, 3, 3], example.norm1);
close(constant.output, example.norm1.beta);
assert(constant.output.every(Number.isFinite), 'Epsilon protects constant-feature tokens');
assert.notDeepEqual(actual.norm1[0].output, actual.norm1[0].normalized, 'Learned gamma/beta are not skipped');
assert.notDeepEqual(actual.norm2[0].output, layerNorm(actual.residual2[0], example.norm1).output,
  'LayerNorm 2 has independent gamma/beta');
const zeroAttention = structuredClone(example);
zeroAttention.attention.outputProjection.values = Array.from({length: 4}, () => Array(4).fill(0));
const noAttention = compute(zeroAttention);
close(noAttention.residual1, noAttention.inputs);
const zeroFfn = structuredClone(example);
zeroFfn.ffn.W2 = Array.from({length: 4}, () => Array(8).fill(0));
zeroFfn.ffn.b2 = [0, 0, 0, 0];
const noFfn = compute(zeroFfn);
close(noFfn.residual2, noFfn.hidden, 'Second residual comes from H, not original X');
assert.notDeepEqual(noFfn.residual2, noFfn.inputs);
const alternateInput = [...actual.hidden[0]]; alternateInput[0] += 1;
const normalizedOther = layerNorm(actual.hidden[1], example.norm1), ffnOther = feedForward(actual.hidden[1], example.ffn);
layerNorm(alternateInput, example.norm1); feedForward(alternateInput, example.ffn);
close(layerNorm(actual.hidden[1], example.norm1), normalizedOther);
close(feedForward(actual.hidden[1], example.ffn), ffnOther);
const changedInput = structuredClone(example);
changedInput.embeddingTable['23'][0] += 2;
const changed = compute(changedInput);
assert.deepEqual(changed.inputs[0], actual.inputs[0]);
assert.notDeepEqual(changed.attended.outputs[0], actual.attended.outputs[0], 'Attention can mix another position into this output');
assert.throws(() => compute({...example, normOrder: 'pre'}), /post-norm/);
assert.throws(() => compute({...example, embeddingScale: 2}), /addition-only/);
assert.throws(() => layerNorm([1, 2, 3, 4], {...identity, epsilon: 0}), /positive/);
assert.throws(() => layerNorm([1, 2, 3, NaN], identity), /Invalid/);
assert.throws(() => layerNorm([1, 2, 3, 4], {...identity, gamma: [1]}), /gamma/);
assert.throws(() => feedForward(actual.hidden[0], {...example.ffn, W2: [[1]]}), /4 -> 8 -> 4/);
assert.throws(() => feedForward(actual.hidden[0], {...example.ffn, b1: [0]}), /bias/);
assert.throws(() => addColumns(actual.inputs, actual.inputs.slice(1)), /positions/);
assert.throws(() => addColumns([[1, 2]], [[3, 4]]), /residual input/);
const stages = ['input', 'attention', 'add1', 'norm1', 'ffn', 'add2', 'norm2'];
for (let mask = 0; mask < 128; mask++) {
  const p = plan(stages.filter((_, i) => mask & 1 << i));
  assert.equal(p.stages.length, 8); assert.equal(p.edges.length, 9);
  for (const item of p.stages) {
    assert(item.x > 0 && item.y > 0 && item.x + item.width < p.width && item.y + item.height < p.height);
  }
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
  const bypasses = p.edges.filter(edge => edge.kind === 'residual');
  assert.deepEqual(bypasses.map(edge => [edge.from, edge.to]), [['input', 'add1'], ['norm1', 'add2']]);
  assert.deepEqual(p.edges.filter(edge => edge.to === 'add1').map(edge => edge.from).sort(), ['attention', 'input']);
  assert.deepEqual(p.edges.filter(edge => edge.to === 'add2').map(edge => edge.from).sort(), ['ffn', 'norm1']);
}
assert.equal(JSON.stringify(example), original);
assert(!/\p{Script=Han}/u.test(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')));
console.log('PASS encoder: Python values for every stage, exact two residual sources, per-token LayerNorm/FFN, population variance, gamma/beta/bias/ReLU, 128 layouts and negative controls');
