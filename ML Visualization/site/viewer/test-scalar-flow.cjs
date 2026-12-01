const assert = require('node:assert/strict');
const {sharedScalar} = require('./backprop-math');
const {plan} = require('./scalar-flow');
const fixture = {x1: 2, x2: 1, weight: 3, bias: 1, target: 12};
const close = (a, b, message) => assert(Math.abs(a - b) < 2e-7 * Math.max(1, Math.abs(b)), `${message}: ${a} != ${b}`);
// Independent forward expression, with optional untied copies and node perturbations.
function objective(input, override = {}) {
  const w = override.w ?? input.weight, b = override.b ?? input.bias, y = override.y ?? input.target;
  const u = override.u ?? (override.w1 ?? w) * (override.x1 ?? input.x1);
  const v = override.v ?? (override.w2 ?? w) * (override.x2 ?? input.x2);
  const s = override.s ?? u + v, prediction = override.prediction ?? s + b;
  const residual = override.residual ?? prediction - y;
  return override.loss ?? residual * residual;
}
const cases = [fixture, {...fixture, weight: 0}, {...fixture, x2: -2}, {...fixture, target: 10},
  {x1: -.7, x2: 1.3, weight: -1.4, bias: .2, target: 2.5}];
for (const input of cases) {
  const before = JSON.stringify(input), result = sharedScalar(input), epsilon = 1e-5;
  close(result.values.loss, objective(input), 'Loss');
  for (const [key, value] of Object.entries(result.values)) {
    const numerical = (objective(input, {[key]: value + epsilon}) - objective(input, {[key]: value - epsilon})) / (2 * epsilon);
    close(result.gradients[key], numerical, 'dL/d' + key);
  }
  for (const [index, contribution] of result.weightContributions.entries()) {
    const key = 'w' + (index + 1), w = input.weight;
    const numerical = (objective(input, {[key]: w + epsilon}) - objective(input, {[key]: w - epsilon})) / (2 * epsilon);
    close(contribution.value, numerical, 'Untied weight use ' + key);
  }
  close(result.weightContributions.reduce((sum, c) => sum + c.value, 0), result.gradients.w, 'Accumulate raw gradients');
  assert.equal(JSON.stringify(input), before);
}
const result = sharedScalar(fixture);
assert.deepEqual(result.values, {x1: 2, x2: 1, w: 3, b: 1, y: 12, u: 6, v: 3, s: 9, prediction: 10, residual: -2, loss: 4});
assert.equal(result.gradients.loss, 1); assert.equal(result.gradients.residual, -4);
assert.equal(result.gradients.w, -12); assert.equal(result.gradients.b, -4);
assert.equal(result.gradients.x1, -12); assert.equal(result.gradients.x2, -12); assert.equal(result.gradients.y, 4);
assert.deepEqual(result.weightContributions.map(c => c.value), [-8, -4]);
const cancellation = sharedScalar({...fixture, x2: -2});
assert.equal(cancellation.gradients.w, 0);
assert(cancellation.weightContributions.every(c => c.value !== 0));
for (const bad of [NaN, Infinity, '3']) assert.throws(() => sharedScalar({...fixture, weight: bad}));
const scene = plan(fixture);
for (const node of scene.nodes.filter(n => n.phase === 'forward')) {
  const backward = scene.nodes.find(n => n.id === 'backward-' + node.key);
  assert.equal(node.cx, backward.cx); assert.equal(backward.cy - node.cy, scene.offset);
  assert.equal(backward.value, result.gradients[node.key]);
}
assert.equal(scene.nodes.filter(n => n.key === 'w').length, 2, 'One identity drawn once per phase');
for (const edge of scene.edges.filter(e => e.phase === 'forward')) {
  const backward = scene.edges.find(e => e.from === edge.to.replace('forward-', 'backward-') && e.to === edge.from.replace('forward-', 'backward-'));
  assert(backward); assert.equal(backward.local, edge.local);
  backward.points.forEach((point, index) => {
    const forward = edge.points[edge.points.length - 1 - index];
    close(point.x, forward.x, 'Paired x'); close(point.y - scene.offset, forward.y, 'Paired y');
  });
}
console.log('PASS paired scalar: every intermediate/leaf gradient, untied use contributions, cancellation, single shared w and aligned reverse topology');
