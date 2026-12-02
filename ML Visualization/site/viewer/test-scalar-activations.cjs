const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {sharedScalar} = require('./backprop-math');
const {create, advance} = require('./scalar-training');
const {plan} = require('./scalar-flow');
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'demos/backprop/scalar-example.js'), 'utf8'), context);
const presets = JSON.parse(JSON.stringify(context.window.SCALAR_FLOW_EXAMPLES));
const close = (a, b, why) => assert(Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b)), `${why}: ${a} != ${b}`);
function objective(input, override = {}) {
  const w = override.w ?? input.weight, x1 = override.x1 ?? input.x1, x2 = override.x2 ?? input.x2;
  const u = override.u ?? (override.w1 ?? w) * x1, v = override.v ?? (override.w2 ?? w) * x2;
  const z = override.z ?? (override.s ?? u + v) + (override.b ?? input.bias);
  const activated = input.activation === 'relu' ? Math.max(0, z) : 1 / (1 + Math.exp(-z));
  const prediction = override.prediction ?? activated;
  const r = override.residual ?? prediction - (override.y ?? input.target);
  return override.loss ?? r * r;
}
for (const mode of ['relu', 'sigmoid']) for (const weight of [-2, -.75, 0, 1.25, 3]) {
  const input = {...presets[mode], weight}, saved = JSON.stringify(input), result = sharedScalar(input), eps = 1e-5;
  close(result.values.loss, objective(input), 'Activated objective');
  for (const [key, value] of Object.entries(result.values)) {
    const numeric = (objective(input, {[key]: value + eps}) - objective(input, {[key]: value - eps})) / (2 * eps);
    close(result.gradients[key], numeric, `${mode} dL/d${key}`);
  }
  for (const [index, contribution] of result.weightContributions.entries()) {
    const key = 'w' + (index + 1);
    const numeric = (objective(input, {[key]: weight + eps}) - objective(input, {[key]: weight - eps})) / (2 * eps);
    close(contribution.value, numeric, `${mode} independent ${key}`);
  }
  assert.equal(JSON.stringify(input), saved);
  assert.equal(result.operations.filter(n => n.op === mode).length, 1);
  const scene = plan(input);
  assert.equal(scene.nodes.filter(n => n.activation === mode).length, 2);
  const local = scene.edges.find(e => e.from === 'backward-prediction' && e.to === 'backward-z');
  assert(local); assert.equal(local.local, result.edges.find(e => e.from === 'z').local);
  const original = create(input), next = advance(original);
  close(next.input.weight, weight - original.learningRate * result.gradients.w, 'Weight SGD');
  close(next.input.bias, input.bias - original.learningRate * result.gradients.b, 'Bias SGD uses same pass');
}
for (const z of [-1, 0, 1]) {
  const result = sharedScalar({...presets.relu, x1: 0, x2: 0, weight: 0, bias: z});
  assert.equal(result.edges.find(e => e.from === 'z').local, z > 0 ? 1 : 0, 'ReLU uses zero subgradient at the kink');
}
let blocked = create({...presets.relu, weight: -1});
for (let i = 0; i < 10; i++) blocked = advance(blocked);
assert.equal(blocked.input.weight, -1); assert.equal(blocked.input.bias, 1);
assert.equal(blocked.history.at(-1).loss, 144, 'A nonzero loss can have zero parameter gradients');
const midpoint = sharedScalar(presets.sigmoid);
assert.equal(midpoint.values.prediction, .5); assert.equal(midpoint.edges.find(e => e.from === 'z').local, .25);
close(midpoint.gradients.w, -.45, 'Sigmoid squared-error weight gradient');
close(midpoint.gradients.b, -.15, 'Sigmoid squared-error bias gradient');
let state = create(presets.sigmoid);
for (let i = 0; i < 30; i++) {
  const next = advance(state);
  assert(next.history.at(-1).loss < state.history.at(-1).loss);
  assert.equal(next.input.target, .8); state = next;
}
for (const bias of [-1000, -40, 40, 1000]) {
  const result = sharedScalar({...presets.sigmoid, x1: 0, x2: 0, bias});
  const local = result.edges.find(e => e.from === 'z').local;
  assert(Number.isFinite(result.values.loss) && local >= 0 && local <= .25);
  if (Math.abs(bias) === 40) assert(local > 0, 'Stable derivative remains nonzero before display rounding');
}
assert.throws(() => sharedScalar({...presets.none, activation: 'softmax'}), /Unsupported scalar activation/);
assert.equal(plan(presets.none).nodes.filter(n => n.activation).length, 0, 'None keeps the accepted linear graph');
console.log('PASS scalar activations: ReLU kink/inactive region, stable sigmoid, every derivative/use contribution and real SGD');
