const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {compute} = require('./multihead-math');
const {plan} = require('./multihead-glyph');
const {project} = require('./attention-math');
const {cubicHits} = require('./edge-routing');
const directory = path.join(__dirname, 'demos/multihead-attention');
execFileSync('python3', ['-B', path.join(directory, 'reference.py'), '--check'], {stdio: 'inherit'});
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.ATTENTION_EXAMPLE)), original = JSON.stringify(example);
function close(actual, expected) {
  if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length); expected.forEach((item, i) => close(actual[i], item));
  } else assert(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}
const actual = compute(example), reference = example.referenceResults;
close(actual.inputs, reference.inputs);
close(actual.concatenated, reference.concatenated); close(actual.outputs, reference.outputs);
for (const [i, head] of actual.heads.entries()) {
  for (const role of ['Q', 'K', 'V', 'contexts']) close(head[role], reference.heads[i][role]);
  for (const [j, read] of head.reads.entries()) {
    for (const key of Object.keys(reference.heads[i].reads[j])) close(read[key], reference.heads[i].reads[j][key]);
    close(read.weights.reduce((a, b) => a + b), 1);
    assert(read.weights.every(value => value > 0), 'No masking or hard selection');
  }
}
assert.notDeepEqual(actual.heads[0].reads[1].weights, actual.heads[1].reads[1].weights, 'Independent heads can attend differently');
for (let i = 0; i < 3; i++) {
  assert.deepEqual(actual.concatenated[i], [...actual.heads[0].contexts[i], ...actual.heads[1].contexts[i]]);
  assert.equal(actual.outputs[i].length, actual.inputs[i].length);
  assert.notDeepEqual(actual.outputs[i], actual.concatenated[i], 'W_O is a real non-identity projection');
  assert.notDeepEqual(actual.concatenated[i], [...actual.heads[0].contexts[i], ...actual.heads[1].contexts[(i + 1) % 3]], 'No cross-position concat');
}
const changedHead = structuredClone(example);
changedHead.heads[1].projections.V.values[0][0] += 1;
const changed = compute(changedHead);
close(changed.heads[0].contexts, actual.heads[0].contexts);
assert.notDeepEqual(changed.heads[1].contexts, actual.heads[1].contexts, 'Head 2 weights do not alias Head 1');
const tied = structuredClone(example);
tied.heads[1].projections.Q.id = tied.heads[0].projections.Q.id;
assert.throws(() => compute(tied), /independent/);
const noOutput = structuredClone(example); delete noOutput.outputProjection;
assert.throws(() => compute(noOutput), /Output projection/);
const badOutput = structuredClone(example); badOutput.outputProjection.values[0].pop();
assert.throws(() => compute(badOutput), /Output projection/);
assert.throws(() => compute({...example, heads: example.heads.slice(0, 1)}), /two distinct/);
assert.throws(() => compute({...example, initialQuery: 'missing'}), /Unknown initial/);
const sameReadDifferentPosition = actual.heads.flatMap(head => head.contexts[0]);
assert.notDeepEqual(project(example.outputProjection.values, sameReadDifferentPosition), actual.outputs[1]);
const stages = ['head.0', 'head.1', 'output-projection'];
for (let mask = 0; mask < 8; mask++) {
  const p = plan(stages.filter((_, i) => mask & 1 << i));
  assert.equal(p.inputs.length, 3); assert.equal(p.outputs.length, 3);
  assert.equal(p.heads.length, 2); assert.equal(p.concatenated.length, 3);
  assert.equal(p.edges.length, 42); assert.equal(p.uses.length, 21);
  const frames = [...p.inputs, ...p.outputs, ...p.concatenated, p.wo,
    ...p.heads.flatMap(head => [...head.contexts, head.operation, ...head.projections])];
  for (const frame of frames) {
    assert(frame.x >= 0 && frame.y >= 0 && frame.x + frame.width <= p.width && frame.y + frame.height < p.height);
  }
  for (const edge of p.edges) {
    assert(edge.points[0].y > edge.points.at(-1).y, edge.from + ' → ' + edge.to);
    assert.equal(edge.points[0].x, edge.points[1].x);
    assert.equal(edge.points.at(-1).x, edge.points.at(-2).x);
    assert.equal(cubicHits(edge.points, frames), false, edge.from + ' → ' + edge.to);
  }
  for (const head of p.heads) {
    assert.equal(head.id, example.heads[head.index].id);
    for (const parameter of head.projections) {
      assert.equal(parameter.id, example.heads[head.index].projections[parameter.role].id);
      const uses = p.uses.filter(use => use.parameter === parameter.id);
      assert.equal(uses.length, 3);
      for (const use of uses) {
        assert.equal(p.edges.find(edge => edge.to === use.id).from, 'x.' + use.position, 'Same X feeds all six head matrices');
        assert.equal(use.y, parameter.y + parameter.height);
        assert(use.x > parameter.x && use.x < parameter.x + parameter.width);
      }
    }
    for (const item of head.contexts) {
      const edge = p.edges.find(edge => edge.from === item.id);
      assert.equal(edge.to, 'concat.' + item.index);
      assert.equal(edge.head, head.index); assert.equal(edge.position, item.index);
    }
  }
  for (let i = 0; i < 3; i++) {
    const edges = p.edges.filter(edge => edge.to === 'concat.' + i);
    assert.equal(edges.length, 2);
    assert.deepEqual(edges.map(edge => edge.from), ['context.0.' + i, 'context.1.' + i]);
    assert.equal(p.edges.find(edge => edge.from === 'concat.' + i).to, 'W_O.use.' + i);
    assert.equal(p.edges.find(edge => edge.from === 'W_O.use.' + i).to, 'output.' + i);
  }
}
assert.equal(JSON.stringify(example), original);
assert(!/\p{Script=Han}/u.test(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')));
console.log('PASS multi-head: independent Python projections/weights, two heads, same-position concat, real W_O, 8 layouts, sharing and negative controls');
