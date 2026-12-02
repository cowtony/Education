const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const math = require('./function-fit-math');
const directory = path.join(__dirname, 'demos/function-fit'), context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(directory, 'example-data.js'), 'utf8'), context);
const example = JSON.parse(JSON.stringify(context.window.FUNCTION_FIT_EXAMPLE)), before = JSON.stringify(example);
const reference = JSON.parse(execFileSync('python3', ['-B', path.join(directory, 'reference.py')], {encoding: 'utf8', maxBuffer: 1024 * 1024}));
assert.deepEqual(example.config, reference.config);
assert.deepEqual([example.config.domain, example.config.sampleCount, example.config.evaluationCount, example.config.ridge], [[-3, 3], 121, 601, .0001]);
function close(actual, expected, tolerance = 2e-7) {
  if (Array.isArray(expected)) { assert.equal(actual.length, expected.length); expected.forEach((v, i) => close(actual[i], v, tolerance)); }
  else if (expected && typeof expected === 'object') for (const k of Object.keys(expected)) close(actual[k], expected[k], tolerance);
  else if (typeof expected === 'number') assert(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
  else assert.equal(actual, expected);
}
const config = example.config;
assert.deepEqual(config.activations, ['relu', 'sigmoid', 'hardsigmoid']);
for (const kind of config.activations) for (const target of config.targets) for (const count of config.counts) {
  const key = `${kind}:${target}:${count}`, fixture = reference.reference[key];
  const initial = math.create(config, {activation: kind, target, count}), snapshot = JSON.stringify(initial);
  const fitted = math.fit(initial, config);
  assert.equal(JSON.stringify(initial), snapshot, 'Fitting must not mutate its input');
  close(example.reference[key], fixture, 1e-12);
  close(fitted.units, fixture.units); close(fitted.bias, fixture.bias);
  for (const point of fixture.points) close(math.evaluate(fitted, point.x), point);
  close(math.mse(math.sample(fitted, config.evaluationCount)), fixture.mse);
  const rows = math.sample(fitted, config.sampleCount);
  const errors = rows.map(r => r.prediction - r.target);
  close(errors.reduce((a, b) => a + b, 0), 0, 1e-8);
  for (let i = 0; i < count; i++) close(rows.reduce((sum, r, j) => sum + r.h[i] * errors[j], 0) + config.ridge * fitted.units[i].v, 0, 1e-8);
  for (let n = 0; n <= count; n++) {
    const at = math.evaluate(fitted, .75, n);
    close(at.prediction, at.terms.slice(0, n).reduce((a, b) => a + b, fitted.bias), 1e-12);
    assert.equal(at.h.length, count, 'Partial sum excludes terms, not hidden computations');
  }
  if (kind === 'linear') {
    const equivalent = math.linearEquivalent(fitted);
    for (const x of [-3, -1.7, 0, .8, 3]) close(math.evaluate(fitted, x).prediction, equivalent.slope * x + equivalent.intercept, 1e-11);
  }
}
assert.deepEqual(config.counts, [2, 3, 4], 'Use few complete curves; four in the default');
const chosen = math.construction(config);
assert.deepEqual(chosen.units, [{w: 1, b: 2.5, v: 1}, {w: 1, b: .5, v: -1}, {w: 1, b: -.5, v: -1}, {w: 1, b: -2.5, v: 1}]);
assert.equal(chosen.target, 'bump', 'The default target must be a smooth curve, not the exact piecewise-linear sum');
const defaultRows = math.sample(chosen, 601);
assert(math.mse(defaultRows) > .001 && math.mse(defaultRows) < .1, 'Default is a visible, non-exact approximation');
close(math.target('bump', 1), 2 * Math.exp(-.5), 1e-12);
assert(Math.abs(math.evaluate(chosen, 1).prediction - math.target('bump', 1)) > .2);
for (const p of reference.constructionReference) close(math.evaluate(chosen, p.x), p, 1e-12);
const exact = math.construction(config, 4, 'trapezoid');
close(math.sample(exact, 601).map(p => p.prediction), math.sample(exact, 601).map(p => p.target), 1e-12);
for (const p of reference.exactConstructionReference) close(math.evaluate(exact, p.x), p, 1e-12);
assert(math.mse(math.sample(math.construction(config, 3, 'trapezoid'), 601)) > .001, 'Removing the last term breaks the right-hand cancellation');
const detached = math.construction(config); detached.units[0].v = 99;
assert.equal(config.construction.units[0].v, 1);
const fitted = math.fit(math.create(config, config.initial), config);
assert(math.mse(math.sample(fitted, 121)) < math.mse(math.sample(chosen, 121)), 'Optional readout fit improves the smooth-curve fit on its training grid');
assert(fitted.units.some(u => u.v < 0), 'Signed weights can subtract activation shapes');
const edited = structuredClone(fitted); edited.units[2].w = -.8; edited.units[2].b = 1.2; edited.units[1].w = 0; edited.units[1].b = 0;
const refitted = math.fit(edited, config);
assert.deepEqual(refitted.units.map(({w, b}) => ({w, b})), edited.units.map(({w, b}) => ({w, b})));
assert.equal(refitted.units[1].v, 0, 'Zero feature has zero regularized output weight');
const duplicates = {...edited, units: edited.units.map(() => ({w: 1, b: 0, v: 2}))};
assert(math.sample(math.fit(duplicates, config), 31).every(p => Number.isFinite(p.prediction)));
assert.notEqual(math.evaluate(fitted, .75).prediction, math.evaluate({...fitted, bias: fitted.bias + 1}, .75).prediction);
assert.throws(() => math.create(config, {...config.initial, count: 5}));
assert.throws(() => math.construction(config, 5));
assert.throws(() => math.construction(config, 3, 'sine'));
assert.throws(() => math.evaluate(fitted, NaN));
assert.throws(() => math.evaluate(fitted, 0, -1));
assert.throws(() => math.evaluate(fitted, 0, 5));
assert.throws(() => math.fit(fitted, {...config, ridge: 0}));
assert.throws(() => math.validate({...fitted, units: []}));
assert.throws(() => math.validate({...fitted, activation: 'unknown'}));
assert.throws(() => math.activation('unknown', 0));
assert.throws(() => math.target('unknown', 0));
assert.throws(() => math.linearEquivalent(fitted));
assert.equal(math.activation('sigmoid', 1000), 1); assert.equal(math.activation('sigmoid', -1000), 0);
for (const [x, value] of [[-1000,0],[-3,0],[-1.5,.25],[0,.5],[1.5,.75],[3,1],[1000,1]]) {
  assert.equal(math.activation('hardsigmoid', x), value);
}
for (const x of [-2, 0, 2]) {
  close((math.activation('hardsigmoid', x + 1e-5) - math.activation('hardsigmoid', x - 1e-5)) / 2e-5, 1/6, 1e-10);
}
assert.equal(JSON.stringify(example), before);
console.log('PASS activation functions: ReLU/Sigmoid/Hard Sigmoid, exact saturation bounds, 54 Python readout fits and immutable/negative controls');
