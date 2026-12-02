const assert = require('node:assert/strict');
const {extent, geometry, ticks} = require('./function-plot');
const series = [{points: [{x: -3, y: -2}, {x: 0, y: 1}, {x: 3, y: 4}]}];
const range = extent(series, [0]); assert(range[0] < -2 && range[1] > 4);
const flat = extent([{points: [{x: 0, y: 2}]}]); assert(flat[0] < 2 && flat[1] > 2);
assert.deepEqual(ticks([-.24, 2.24]), [0, .5, 1, 1.5, 2]);
assert.deepEqual(ticks([-7.32, 6.32]), [-6, -3, 0, 3, 6]);
for (const compact of [false, true]) {
  const p = geometry([-3, 3], range, {width: 300, height: 200, compact});
  assert.equal(p.x(-3), p.box.x); assert.equal(p.x(3), p.box.x + p.box.width);
  assert(Math.abs(p.y(range[1]) - p.box.y) < 1e-10);
  assert(Math.abs(p.y(range[0]) - p.box.y - p.box.height) < 1e-10);
  assert(p.box.x >= 0 && p.box.y >= 0 && p.box.x + p.box.width < p.width);
}
assert.throws(() => extent([{points: [{x: 0, y: NaN}]}]));
assert.throws(() => extent([]));
assert.throws(() => geometry([3, -3], range));
assert.throws(() => geometry([-3, 3], [2, 2]));
assert.throws(() => geometry([-3, 3], range, {width: 10}));
console.log('PASS shared function plots: true domains/ranges, constant/negative data, compact bounds and invalid-value rejection');
