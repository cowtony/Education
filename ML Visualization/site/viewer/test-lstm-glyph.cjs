const assert = require('node:assert/strict');
const path = require('node:path');
const {readModel} = require('./validate.cjs');
const {validateModel} = require('./schema');
const {plan} = require('./lstm-cell-glyph');
const model = JSON.parse(JSON.stringify(readModel(path.join(__dirname, 'demos/rnn/lstm'))));
assert.equal(validateModel(model).nodeCount, 2, 'Only the shared cell and its parameter definition, no invented readout');
for (const expanded of [false, true]) {
  const p = plan(model.groups[0], {expanded});
  assert.equal(p.gates.length, 4);
  assert.deepEqual(p.gates.map(g => g.activation), ['sigmoid', 'sigmoid', 'tanh', 'sigmoid']);
  assert(p.gates.every(g => g.shape.join(',') === '2,3'));
  assert.deepEqual(p.blocks.find(b => b.id === 'joined').shape, [2, 7]);
  assert(!p.edges.some(e => e.from === 'c.previous' && e.to === 'joined'));
  assert(p.embedding.y>p.frame.y+p.frame.height);
  assert(p.blocks.find(b=>b.id==='x.current').y>p.embedding.y);
  assert.deepEqual(p.loopbacks.map(e=>[e.from,e.to,e.state]),[['c.next','c.previous','c'],['h.next','h.previous','h']]);
  assert(p.loopbacks[0].points.some(q=>q.y<p.frame.y));
  assert(p.loopbacks[1].points.some(q=>q.x>p.frame.x+p.frame.width));
  for (const [from, to] of [['c.previous', 'keep'], ['f', 'keep'], ['keep', 'sum'], ['i', 'write'], ['g', 'write'],
    ['write', 'sum'], ['sum', 'c.next'], ['c.next', 'tanh'], ['tanh', 'expose'], ['o', 'expose'], ['expose', 'h.next']]) {
    assert(p.edges.some(e => e.from === from && e.to === to), `${from} → ${to}`);
  }
  const [x, w, b, y] = p.dense.parts;
  assert.deepEqual([x.shape,w.shape,b.shape,y.shape],[[2,7],[7,12],[1,12],[2,12]]);
  for(const part of p.dense.parts)assert.deepEqual(part.displayShape,part.shape,'Every illustrated dimension is exact in this small LSTM');
  for(const gate of [0,1,2,3])assert.equal(w.geometry.colIndices.filter(col=>Math.floor(col/p.hiddenDim)===gate).length,3);
  assert.equal(x.displayShape[1], w.displayShape[0]);
  assert.equal(w.displayShape[1], b.displayShape[1]);
  assert.equal(b.displayShape[1], y.displayShape[1]);
  for (const block of p.blocks) {
    assert.deepEqual(block.geometry.displayShape,block.shape,'Do not sample the small state vectors');
    assert(block.x >= 0 && block.x + block.width <= p.width);
    assert(block.y >= 0 && block.y + block.height < p.height);
  }
}
for (const edit of [m => m.groups[0].recurrentCell.gateOrder.reverse(), m => m.groups[0].tensors[0].shape[1] = 20,
  m => m.parameters[0].tensors[1].shape = [2, 32]]) {
  const bad = structuredClone(model); edit(bad); assert.throws(() => validateModel(bad));
}
console.log('PASS focused LSTM: gate activations, keep/write/expose dependencies, separate c, packed projection and scope');
