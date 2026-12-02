const assert = require('node:assert/strict');
const {compact, precise, relation, FRACTION_DIGITS} = require('./lesson-number');
assert.equal(FRACTION_DIGITS, 6);
for (const [value, expected] of [[0, '0'], [-0, '0'], [.0412, '0.0412'], [-.016022, '-0.016022'],
  [-.0480667, '-0.048067'], [.000001, '0.000001'], [.0000005, '0.000001'], [12.3456789, '12.345679']]) {
  assert.equal(compact(value), expected);
}
for (const value of [.0000004, -.0000004, Number.MIN_VALUE]) {
  assert.equal(compact(value), '≈0', 'A rounded nonzero value must not masquerade as an exact zero gradient');
  assert.equal(relation(value), '≈ 0');
  assert.notEqual(precise(value), '0');
}
assert.equal(relation(0), '= 0'); assert.equal(relation(1), '= 1');
assert.equal(precise(1e-12), '0.000000000001');
assert.equal(precise(-.0000004), '-0.0000004');
for (const value of [1e-30, -1e-12, -.048066654321, 1e21, -1e20, Number.MAX_VALUE, Number.MIN_VALUE]) {
  assert(!/[eE][+-]?\d/.test(compact(value)));
  assert(!/[eE][+-]?\d/.test(precise(value)));
}
for (const value of [NaN, Infinity, '0.04']) {
  assert.throws(() => compact(value), /finite number/); assert.throws(() => precise(value), /finite number/);
}
console.log('PASS teaching decimals: six-place display, no exponents, explicit near-zero approximation and precise details');
