const assert = require('node:assert/strict');
const {sharedScalar} = require('./backprop-math');
const {create, advance, HISTORY_LIMIT} = require('./scalar-training');
const {parts} = require('./math-text');
const fixture = {x1: 2, x2: 1, weight: 3, bias: 1, target: 12};
const close = (a, b) => assert(Math.abs(a - b) < 1e-10 * Math.max(1, Math.abs(b)), `${a} != ${b}`);
for (const learningRate of [.01, .02, .04]) {
  let state = create(fixture, learningRate);
  const initialError = fixture.weight * (fixture.x1 + fixture.x2) + fixture.bias - fixture.target;
  for (let n = 1; n <= 20; n++) {
    const previous = JSON.stringify(state), old = state;
    state = advance(state);
    assert.equal(JSON.stringify(old), previous, 'Update does not mutate a saved step');
    const r = old.input.weight * (fixture.x1 + fixture.x2) + old.input.bias - fixture.target;
    close(state.input.weight, old.input.weight - learningRate * 2 * r * (fixture.x1 + fixture.x2));
    close(state.input.bias, old.input.bias - learningRate * 2 * r);
    const expectedError = initialError * (1 - 2 * learningRate * ((fixture.x1 + fixture.x2) ** 2 + 1)) ** n;
    close(state.history.at(-1).loss, expectedError ** 2);
    assert(state.history.at(-1).loss <= old.history.at(-1).loss + 1e-14);
    assert.equal(state.lastUpdate.rate, learningRate);
    assert.equal(state.step, n);
    for (const name of ['x1', 'x2', 'target']) assert.equal(state.input[name], fixture[name]);
    const saved = sharedScalar(old.input);
    assert.equal(state.lastUpdate.weight.gradient, saved.gradients.w);
    assert.equal(state.lastUpdate.bias.gradient, saved.gradients.b);
  }
}
let first = advance(create(fixture, .02));
close(first.input.weight, 3.24); close(first.input.bias, 1.08); close(first.history.at(-1).loss, 1.44);
assert.deepEqual(first.lastUpdate.weight, {before: 3, gradient: -12, after: 3.24});
assert.deepEqual(first.initialInput, fixture);
let state = create(fixture, .02);
for (let i = 0; i < 150; i++) state = advance(state);
assert.equal(state.history.length, HISTORY_LIMIT); assert.equal(state.step, 150);
assert.equal(state.history.at(-1).step, 150);
assert(state.history.every(item => Number.isFinite(item.loss)));
const atMinimum = create({...fixture, target: 10});
assert.deepEqual(advance(atMinimum).input, atMinimum.input);
for (const rate of [0, -1, NaN, Infinity]) assert.throws(() => create(fixture, rate), /Learning rate/);
const extreme = create(fixture, 1e308), saved = JSON.stringify(extreme);
assert.throws(() => advance(extreme)); assert.equal(JSON.stringify(extreme), saved);
assert.deepEqual(parts('g_s + g_w = ∂L/∂w'), [{text: 'g', subscript: 's'}, {text: ' + '}, {text: 'g', subscript: 'w'}, {text: ' = ∂L/∂w'}]);
assert.deepEqual(parts('g_x₁ and g_h₃'), [{text: 'g', subscript: 'x₁'}, {text: ' and '}, {text: 'g', subscript: 'h₃'}]);
assert.deepEqual(parts('<img src=x>'), [{text: '<img src=x>'}], 'Text is never parsed as markup');
console.log('PASS scalar SGD: simultaneous w/b updates, closed-form trajectory, immutable snapshots, bounded history, overflow and math subscripts');
