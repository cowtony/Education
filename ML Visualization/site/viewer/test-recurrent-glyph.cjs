const assert = require('node:assert/strict');
const {readModel} = require('./validate.cjs');
const {validateModel} = require('./schema');
const {plan, equation} = require('./recurrent-glyph');
const path = require('node:path');
const model = JSON.parse(JSON.stringify(readModel(path.join(__dirname, 'demos/rnn/model-architecture'))));
const cell = model.groups.find(node => node.id === 'cell');
assert.equal(validateModel(model).nodeCount, 6);
for (const width of [884, 1044, 1200]) {
  const layout = plan(cell, {width, exampleBatch: 16});
  assert.equal(layout.batchSize, 2, 'Declared two-sentence batch wins over any illustrative row count');
  const w = layout.weight, b = layout.bias;
  assert.equal(layout.blocks.filter(part => part.id === 'weight').length, 1);
  assert.equal(layout.steps.length, 5);
  assert.equal(layout.feedback.length, 4);
  const c=layout.computation.input,z=layout.computation.preactivation;
  assert.deepEqual(c.shape,[2,12]);assert.deepEqual(z.shape,[2,8]);
  assert.equal(layout.computation.state,undefined,'Do not repeat the post-activation state inside W');
  assert.equal(c.geometry.displayShape[1], w.geometry.displayShape[0]);
  assert.equal(w.geometry.displayShape[1], b.geometry.displayShape[1]);
  assert.equal(w.geometry.displayShape[1], z.geometry.displayShape[1]);
  assert(Math.abs((c.left+z.left+z.geometry.width)/2-width/2)<.01,'Center the affine operands in the shared band');
  assert.equal(c.geometry.displayShape[0], 2);
  assert.deepEqual(layout.computation.operators.map(op => op.symbol), ['×', '+', '=']);
  for (const [index, step] of layout.steps.entries()) {
    const {input: x, joined: c, state: h} = step;
    assert.equal(c.geometry.displayShape[1], layout.xSlots + layout.hSlots,
      'Input and previous-state columns concatenate, rather than adding elementwise');
    assert.equal(c.geometry.displayShape[1], w.geometry.displayShape[0]);
    assert.equal(w.geometry.displayShape[1], h.geometry.displayShape[1]);
    assert.equal(x.geometry.displayShape[0], h.geometry.displayShape[0], 'Sequences keep separate hidden states');
    assert.equal(x.geometry.displayShape[0], 2);
    assert.equal(b.geometry.displayShape[0], 1);
    assert.equal(b.geometry.displayShape[1], h.geometry.displayShape[1]);
    assert(h.top + h.geometry.height < layout.band.y, 'Shared W band is below the hidden states');
    assert(layout.band.y + layout.band.height < c.top, 'Shared W band is above the input concats');
    assert.deepEqual(step.ports.input, {x: step.center, y: layout.band.y + layout.band.height + 3});
    assert.deepEqual(step.ports.output, {x: step.center, y: layout.band.y - 3});
    assert(step.activation.y - step.activation.size/2 > h.top + h.geometry.height, 'Tanh follows affine and precedes the state');
    assert(step.activation.y + step.activation.size/2 < layout.band.y, 'Activation circle sits between W and h');
    if (index) assert(step.center > layout.steps[index - 1].center, 'Tokens advance left to right');
  }
  for (const operand of [c, w, b, z]) {
    assert(operand.top >= layout.band.y && operand.top + operand.geometry.height <= layout.band.y + layout.band.height,
      'All four affine matrices are inside the shared computation band');
  }
  assert(layout.embedding.y>layout.frame.y+layout.frame.height);
  assert(layout.steps.every(s=>s.input.top>layout.embedding.y));
  assert.equal(layout.output.id,'state.5','Readout starts at the real final state');
  layout.feedback.forEach((edge, index) => {
    assert.equal(edge.fromTime, index + 1); assert.equal(edge.toTime, index + 2);
    assert.equal(edge.end.x, layout.steps[index + 1].hCenter, 'h_t arrives at the next concat hidden columns');
    assert.equal(edge.end.y, layout.steps[index + 1].joined.top + layout.steps[index + 1].joined.geometry.height + 4);
  });
  for (const part of layout.blocks) {
    assert(part.left >= 0 && part.left + part.geometry.width <= width + .001);
    assert(part.top >= 25 && part.top + part.geometry.height < layout.height);
    assert(part.geometry.cells.length <= 512, 'The small-state teaching diagram remains bounded');
    assert(Math.abs(part.geometry.cell - layout.cell) < 1e-8, 'All operand squares use one scale');
  }
  const closed = plan(cell, {width, expanded: false});
  assert(closed.band.height < layout.band.height);
  assert(closed.height < layout.height, 'Collapse reclaims space instead of leaving an empty band');
  assert.equal(closed.computation, null);
  assert.equal(closed.weight, null);
  assert(closed.blocks.every(block => !block.inBand));
  assert.equal(closed.steps.length, layout.steps.length);
  assert.deepEqual(closed.feedback.map(edge => [edge.fromTime, edge.toTime]), layout.feedback.map(edge => [edge.fromTime, edge.toTime]));
  closed.steps.forEach((step, index) => {
    assert.equal(step.center, layout.steps[index].center);
    assert.deepEqual(step.input.shape, layout.steps[index].input.shape);
    assert.deepEqual(step.joined.shape, layout.steps[index].joined.shape);
    assert.deepEqual(step.state.shape, layout.steps[index].state.shape);
  });
}
assert(equation(cell).includes('[x_t | h_(t-1)] [2,12]'));
assert(equation(cell).endsWith('tanh → h_t [2,8]'));
const mutations = [
  [m => m.groups[0].recurrentCell.feedback = 'same-time-step', /delayed feedback/],
  [m => m.groups[0].recurrentCell.inputDim += 1, /embedding matching/],
  [m => m.groups[0].recurrentCell.parameter = 'parameters.readout', /one shared parameter/],
  [m => m.parameters[0].tensors[0].shape.reverse(), /parameter shapes/],
  [m => m.groups[0].recurrentCell.activation = 'softmax', /supports tanh/],
  [m => m.groups[0].children.push({...m.groups[1], id: 'extra'}), /terminal operator/],
  [m => m.groups[0].recurrentCell.tokenSequences.pop(), /sequences must match/],
  [m => m.groups[0].recurrentCell.batchSize = 4, /sequences must match/],
  [m => m.groups[0].recurrentCell.tokenEmbeddings.cat.pop(), /embedding matching/],
  [m => delete m.groups[0].recurrentCell.tokenEmbeddings.cat, /embedding matching/],
  [m => m.groups[0].recurrentCell.timeDirection = 'right-to-left', /advance left to right/],
];
for (const [edit, message] of mutations) {
  const value = JSON.parse(JSON.stringify(model)); edit(value); assert.throws(() => validateModel(value), message);
}
console.log('PASS RNN timeline: unique shared parameter geometry, ordered slices, next-state concat, broadcast bias and negative controls');
