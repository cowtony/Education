const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {sharedScalar} = require('./backprop-math');
const {create, advance} = require('./scalar-training');
const {plan, gradientChain} = require('./scalar-flow');
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'demos/backprop/scalar-example.js'), 'utf8'), context);
const fixture = {...context.window.TINY_NETWORK_EXAMPLE};
const close = (a, b) => assert(Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b)), `${a} != ${b}`);
function objective(input, overrides = {}) {
  const u = overrides.u ?? (overrides.untied1 ?? overrides.w ?? input.weight) * (overrides.x1 ?? input.x1);
  const v = overrides.v ?? (overrides.untied2 ?? overrides.w ?? input.weight) * (overrides.x2 ?? input.x2);
  const s = overrides.s ?? u + v, z1 = overrides.z1 ?? s + (overrides.b ?? input.bias);
  const hidden = overrides.hidden ?? Math.max(0, z1);
  const scaled = overrides.scaled ?? hidden * (overrides.w2 ?? input.outputWeight);
  const z2 = overrides.z2 ?? scaled + (overrides.b2 ?? input.outputBias);
  const prediction = overrides.prediction ?? 1 / (1 + Math.exp(-z2));
  const residual = overrides.residual ?? prediction - (overrides.y ?? input.target);
  return overrides.loss ?? residual ** 2;
}
assert.equal(fixture.target, 1);
for (const input of [fixture, {...fixture, weight: -.25}, {...fixture, outputWeight: -.75}, {...fixture, bias: 2, outputBias: -.2}]) {
  const result = sharedScalar(input), eps = 1e-5;
  close(result.values.loss, objective(input));
  for (const [key, value] of Object.entries(result.values)) {
    close(result.gradients[key], (objective(input, {[key]: value + eps}) - objective(input, {[key]: value - eps})) / (2 * eps));
  }
  for (const [i, contribution] of result.weightContributions.entries()) {
    const key = 'untied' + (i + 1);
    close(contribution.value, (objective(input, {[key]: input.weight + eps}) - objective(input, {[key]: input.weight - eps})) / (2 * eps));
  }
  assert.deepEqual(result.parameters.map(p => p.field), ['weight', 'bias', 'outputWeight', 'outputBias']);
  assert.deepEqual(result.operations.filter(n => ['relu', 'sigmoid'].includes(n.op)).map(n => n.op), ['relu', 'sigmoid']);
  const old = create(input), saved = JSON.stringify(old), next = advance(old);
  assert.equal(JSON.stringify(old), saved);
  for (const p of result.parameters) close(next.input[p.field], old.input[p.field] - old.learningRate * result.gradients[p.key]);
}
const result = sharedScalar(fixture);
assert.equal(result.values.z1, 1); assert.equal(result.values.z2, 0); assert.equal(result.values.prediction, .5); assert.equal(result.values.loss, .25);
assert.deepEqual(result.parameters.map(p => result.gradients[p.key]), [-.375, -.125, -.25, -.25]);
let state = create(fixture);
for (let i = 0; i < 40; i++) {
  const next = advance(state); assert(next.history.at(-1).loss < state.history.at(-1).loss);
  assert.equal(next.input.target, 1); state = next;
}
let closed = create({...fixture, weight: -1});
const startLoss = closed.history[0].loss;
for (let i = 0; i < 10; i++) closed = advance(closed);
assert.equal(closed.input.weight, -1); assert.equal(closed.input.bias, fixture.bias); assert.equal(closed.input.outputWeight, fixture.outputWeight);
assert(closed.input.outputBias > fixture.outputBias && closed.history.at(-1).loss < startLoss, 'Output bias can learn through a closed ReLU');
const scene = plan(fixture);
assert.equal(scene.nodes.filter(n => n.activation === 'relu').length, 2);
assert.equal(scene.nodes.filter(n => n.activation === 'sigmoid').length, 2);
assert.equal(scene.nodes.find(n => n.id === 'forward-y').label, 'y · Label');
assert.equal(scene.nodes.find(n => n.id === 'forward-loss').label, 'L · Loss');
assert.equal(scene.nodes.find(n => n.id === 'forward-z2').label, 'z₂ · Logit');
assert(!scene.nodes.find(n => n.id === 'forward-z1').label.includes('Logit'));
const symbol = {w:'w₁', b:'b₁', w2:'w₂', b2:'b₂', scaled:'t', z2:'z₂', z1:'z₁', hidden:'h', prediction:'ŷ', residual:'r', loss:'L', x1:'x₁', x2:'x₂', s:'s', u:'u', v:'v', y:'y'};
for (const edge of scene.edges.filter(e => e.phase === 'backward')) {
  const output = edge.from.slice('backward-'.length), operand = edge.to.slice('backward-'.length);
  assert.equal(edge.derivative, `∂${symbol[output]}/∂${symbol[operand]}`);
  assert(edge.localLabel.startsWith(edge.derivative + ' = '), 'Local derivative names both the output and operand');
}
assert.equal(scene.edges.find(e => e.from === 'backward-z2' && e.to === 'backward-b2').localLabel, '∂z₂/∂b₂ = 1');
assert.equal(scene.edges.find(e => e.from === 'backward-z2' && e.to === 'backward-scaled').localLabel, '∂z₂/∂t = 1');
const biasChain = gradientChain(scene, 'backward-b2');
assert.deepEqual([...biasChain.nodes].sort(), ['backward-b2', 'backward-loss', 'backward-prediction', 'backward-residual', 'backward-z2'].sort());
assert.equal(biasChain.edges.size, 4);
const weightChain = gradientChain(scene, 'backward-w');
assert(weightChain.edges.has('backward-u:backward-w') && weightChain.edges.has('backward-v:backward-w'));
assert.equal(weightChain.edges.size, 11);
assert(!weightChain.nodes.has('backward-b2') && !weightChain.nodes.has('backward-w2') && !weightChain.nodes.has('backward-y'));
assert.equal(gradientChain(scene, 'forward-w').edges.size, 0);
assert.equal(gradientChain(scene, null).nodes.size, 0);
for (const rate of [.01, .1, 1]) {
  const start = create(fixture, rate), next = advance(start);
  for (const p of result.parameters) close(next.input[p.field], fixture[p.field] - rate * result.gradients[p.key]);
}
console.log('PASS two-layer network: both activations, label=1, logit/loss labels, every gradient and simultaneous four-parameter SGD');
