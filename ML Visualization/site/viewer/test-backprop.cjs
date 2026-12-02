const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const {scalar, entry} = require('./backprop-math');

function close(actual, expected, message, tolerance = 1e-12) {
  assert(Number.isFinite(actual) && Number.isFinite(expected), message);
  assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected}`);
}
function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
function objective({x, weight, bias, target}) {
  return 0.5 * (Math.tanh(x * weight + bias) - target) ** 2;
}
function derivative(input, name) {
  const epsilon = 1e-6;
  return (objective({...input, [name]: input[name] + epsilon}) -
    objective({...input, [name]: input[name] - epsilon})) / (2 * epsilon);
}

const scalarCases = [
  {x: 2, weight: 0.5, bias: 0.1, target: 0.8, learningRate: 0.1},
  {x: -1.3, weight: 0.7, bias: -0.2, target: 0.5, learningRate: 0.025},
  {x: 0, weight: -0.3, bias: 0.4, target: -0.2, learningRate: 0.1},
  {x: 1.5, weight: 0, bias: -0.6, target: 0.9, learningRate: 0},
  {x: 4, weight: 5, bias: 0, target: -0.8, learningRate: 0.1},
  {x: 1, weight: -20, bias: 0, target: 0.8, learningRate: 0.1}
];
for (const input of scalarCases) {
  const before = JSON.stringify(input), result = scalar(freeze(input));
  close(result.z, input.x * input.weight + input.bias, 'affine output');
  close(result.prediction, Math.tanh(result.z), 'tanh output');
  close(result.loss, objective(input), 'half squared error');
  close(result.gPrediction, result.prediction - input.target, 'loss seed');
  close(result.localTanh, 1 - result.prediction ** 2, 'local tanh derivative');
  close(result.gZ, result.gPrediction * result.localTanh, 'chain-rule product');
  close(result.gWeight, derivative(input, 'weight'), 'dL/dw finite difference', 1e-9);
  close(result.gBias, derivative(input, 'bias'), 'dL/db finite difference', 1e-9);
  close(result.gInput, derivative(input, 'x'), 'dL/dx finite difference', 1e-9);
  close(result.nextWeight, input.weight - input.learningRate * result.gWeight, 'one SGD update');
  assert.equal(JSON.stringify(input), before, 'scalar evaluation does not mutate its inputs');
}
const matched = {...scalarCases[0], target: Math.tanh(scalarCases[0].x * scalarCases[0].weight + scalarCases[0].bias)};
for (const field of ['loss', 'gPrediction', 'gZ', 'gWeight', 'gBias', 'gInput']) close(scalar(matched)[field], 0, `exact prediction: ${field}`);
assert.equal(scalar(matched).nextWeight, matched.weight);
assert(objective({...scalarCases[1], weight: scalar(scalarCases[1]).nextWeight}) < objective(scalarCases[1]),
  'The chosen small illustrative SGD step descends the scalar objective');

const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'demos/backprop/example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.BACKPROP_EXAMPLE));
const before = JSON.stringify(example);
freeze(example);
assert.equal(example.kernel.length, example.inputDim + example.hiddenDim);
assert(example.kernel.every(row => row.length === example.hiddenDim));
assert.deepEqual(example.result.steps.map(step => step.time), [3, 2, 1]);
assert(example.finiteDifferenceMaxError < 1e-8);
const defaultScalar = scalar(example.scalar);
close(defaultScalar.loss, objective(example.scalar), 'published scalar fixture');

for (let row = 0; row < example.kernel.length; row++) {
  for (let column = 0; column < example.hiddenDim; column++) {
    const selection = entry(example, row, column);
    assert.deepEqual(selection.contributions.map(contribution => contribution.time), [3, 2, 1]);
    assert.equal(selection.contributions.length, example.timeSteps);
    let independentTotal = 0;
    for (const contribution of selection.contributions) {
      const step = example.result.steps.find(step => step.time === contribution.time);
      const outerProduct = step.joined.reduce((sum, sample, batch) =>
        sum + sample[row] * step.delta[batch][column], 0);
      close(contribution.value, outerProduct, `per-use X^T delta at ${contribution.time}:[${row},${column}]`);
      independentTotal += outerProduct;
    }
    close(selection.total, independentTotal, 'sum of shared per-use contributions');
    close(selection.total, example.result.gradKernel[row][column], 'selected total agrees with verified gradient');
    close(selection.weight, example.kernel[row][column], 'selected shared parameter');
    close(selection.nextWeight, selection.weight - example.learningRate * selection.total, 'one update after accumulation');
    if (row >= example.inputDim) {
      close(selection.contributions.find(contribution => contribution.time === 1).value, 0,
        'h_0=0 means the first W_h contribution is zero');
    }
  }
}
for (const [row, column] of [
  [-1, 0], [example.kernel.length, 0], [0, -1], [0, example.hiddenDim],
  [0.5, 0], [0, 1.5], [NaN, 0], [0, Infinity], [undefined, 0], [0, null], ['1', 0], [0, '1']
]) assert.throws(() => entry(example, row, column), /Invalid kernel entry/);
assert.equal(JSON.stringify(example), before, 'selection and SGD preview do not mutate model data');
const first = entry(example, 0, 0);
first.contributions[0].value = 123;
assert.notEqual(entry(example, 0, 0).contributions[0].value, 123, 'each selection returns independent presentation data');

// Exercise the same API export used by the offline browser page.
const browserContext = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'backprop-math.js'), 'utf8'), browserContext);
close(browserContext.ModelAtlasBackpropMath.scalar(example.scalar).loss, defaultScalar.loss, 'browser scalar export');
close(browserContext.ModelAtlasBackpropMath.entry(example, 0, 0).total, first.total, 'browser entry export');

for (const [script, args] of [['reference.py', ['--check']], ['test_reference.py', []]]) {
  const result = spawnSync(process.env.PYTHON || 'python3',
    [path.join(__dirname, 'demos/backprop', script), ...args], {cwd: __dirname, stdio: 'inherit'});
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `Backprop reference verification failed: ${script}`);
}
console.log('PASS backprop math: scalar chain rule, all per-use/shared matrix entries, bias broadcast, sum reduction, independent finite differences, immutable SGD preview and invalid selections');
