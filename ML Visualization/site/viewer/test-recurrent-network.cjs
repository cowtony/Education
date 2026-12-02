const assert = require('node:assert/strict');
const path = require('node:path');
const {readModel} = require('./validate.cjs');
const {validateModel} = require('./schema');
const {plan} = require('./recurrent-network');
for (const focus of ['bidirectional', 'stacked']) {
  const model = JSON.parse(JSON.stringify(readModel(path.join(__dirname, 'demos/rnn', focus))));
  validateModel(model);
  const node = model.groups[0], stack = node.recurrentStack;
  assert.equal(stack.presentation, focus); assert.equal(stack.type, 'rnn');
  const ids = stack.layers.flatMap(layer => layer.directions.map(bank => bank.id));
  const collapsed = plan(node);
  for (const openBanks of [[], [ids[0]], [ids[1]], ids]) {
    const p = plan(node, {openBanks});
    assert.equal(p.banks.length, 2); assert.equal(new Set(p.banks.map(b => b.parameter)).size, 2);
    assert.equal(p.edges.filter(e => e.kind === 'time').length, 4);
    assert.equal(p.banks.filter(b => b.detail).length, openBanks.length);
    for (const edge of p.edges.filter(e => e.kind === 'time')) assert.equal(edge.toTime - edge.fromTime, edge.bank.endsWith('reverse') ? -1 : 1);
    for (const edge of p.edges.filter(e => e.kind === 'layer')) {
      assert.equal(edge.fromLayer, 1); assert.equal(edge.toLayer, 2);
      assert(edge.from.endsWith('.' + edge.time) && edge.to.endsWith('.' + edge.time));
    }
    const readout = p.edges.filter(e => e.kind === 'readout');
    assert.equal(readout.length,focus==='bidirectional'?2:0);
    if(focus==='bidirectional')assert(readout[0].from.endsWith('.forward.h.3'));
    assert(p.embedding.y>p.frame.height,'Embedding layer is outside and below the RNN frame');
    assert.equal(p.output.id,focus==='bidirectional'?'readout.context':'layer2.forward.h.3');
    {
      if (focus === 'bidirectional') assert(readout[1].from.endsWith('.reverse.h.1'));
      assert.equal(p.edges.filter(e => e.kind === 'layer').length, focus === 'bidirectional' ? 0 : 3);
      const inputEdges = p.edges.filter(e => e.kind === 'input');
      assert.equal(inputEdges.length, focus === 'bidirectional' ? 6 : 3);
      const joins = p.cards.filter(card => card.role === 'concat');
      assert.equal(joins.length, 6);
      assert.equal(joins.filter(join => !join.hiddenFrom).length, 2);
      assert.equal(p.edges.filter(edge => edge.kind === 'affine').length, 6);
      assert.equal(p.edges.filter(edge => edge.kind === 'update').length, 6);
      for (const bank of p.banks) {
        assert(bank.band.width > p.width / 2, 'A shared W spans its time row, not a detached sidebar badge');
        assert.equal(bank.band.x, bank.steps[0].x);
        assert.equal(bank.band.x + bank.band.width, bank.steps.at(-1).x + bank.steps.at(-1).width);
        for (const state of bank.steps) assert(bank.band.y > state.y + state.height, 'Shared affine sits below its states');
        assert(bank.band.y + bank.band.height < p.inputs[0].y, 'Inputs remain below both affine banks');
        if (bank.expanded) {
          assert.equal(bank.detail.inline, true, 'No bottom detail window');
          assert(bank.detail.x >= bank.band.x && bank.detail.x + bank.detail.width <= bank.band.x + bank.band.width);
          assert(bank.detail.y >= bank.band.y + 54 && bank.detail.y + bank.detail.height <= bank.band.y + bank.band.height);
        }
      }
      for (const input of p.inputs) {
        assert.deepEqual(input.geometry.displayShape, [stack.batchSize, stack.inputDim]);
        assert.equal(input.geometry.cells.length, stack.batchSize * stack.inputDim);
        const fanout = inputEdges.filter(e => e.from === input.id);
        assert.equal(fanout.length, focus === 'bidirectional' ? 2 : 1, 'Raw tokens only feed first-layer banks');
        assert.equal(new Set(fanout.map(e => e.bank)).size, fanout.length);
        if (fanout.length === 2) assert.notEqual(fanout[0].points[0].x, fanout[1].points[0].x, 'Separate input fan-out ports');
        for (const bank of p.banks.filter(bank => bank.layer === 1)) {
          const state = bank.steps[input.time - 1];
          assert(state.y + state.height < input.y, 'Both direction rows sit above all inputs');
          if(p.context)assert(p.context.y+p.context.height<state.y,'Concat sits above both directions');
          const route = fanout.find(e => e.bank === bank.id), join = joins.find(join => join.id === route.to);
          assert(join, 'Raw input goes to concat, not directly to h or W');
          assert.equal(join.time, input.time); assert.equal(join.inputFrom, input.id);
          assert.deepEqual(join.shape, [stack.batchSize, stack.inputDim + stack.hiddenDim]);
          assert.equal(route.toPart, 'x'); assert.deepEqual(route.points.at(-1), join.xPort);
          const previousTime = input.time + (bank.direction === 'reverse' ? 1 : -1), previous = bank.steps[previousTime - 1];
          assert.equal(join.hiddenFrom, previous?.id || null);
          const feedback = p.edges.filter(edge => edge.kind === 'time' && edge.to === join.id);
          assert.equal(feedback.length, previous ? 1 : 0, 'Only traversal boundaries use zero state');
          if (previous) {
            assert.equal(feedback[0].from, previous.id); assert.equal(feedback[0].toPart, 'h');
            assert.deepEqual(feedback[0].points.at(-1), join.hPort);
          }
          const affine = p.edges.find(edge => edge.kind === 'affine' && edge.from === join.id);
          const update = p.edges.find(edge => edge.kind === 'update' && edge.from === affine.to);
          assert.equal(p.edges.find(e=>e.kind==='activation'&&e.from===update.to).to,state.id);
          assert.equal(affine.parameter, bank.parameter); assert.equal(update.parameter, bank.parameter);
          assert.equal(affine.points.at(-1).y, bank.band.y + bank.band.height + 3);
          assert.equal(update.points[0].y, bank.band.y - 3);
          for (const points of [route.points, affine.points, update.points]) {
            assert(points[0].y > points.at(-1).y, 'Both affine entry and state output move upward');
            assert.equal(points[0].x, points[1].x, 'Normal departure');
            assert.equal(points.at(-1).x, points.at(-2).x, 'Normal arrival');
            points.slice(1).forEach((point, i) => assert(point.y <= points[i].y));
          }
        }
      }
      const growth = p.banks.reduce((sum, bank, i) => sum + bank.band.height - collapsed.banks[i].band.height, 0);
      assert(Math.abs(p.inputs[0].y - collapsed.inputs[0].y - growth) < 1e-9, 'Input moves down by exactly the inline expansion height');
      for (const bank of p.banks) {
        const without = plan(node, {openBanks: openBanks.filter(id => id !== bank.id)}).banks.find(b => b.id === bank.id);
        assert.equal(bank.band.y, without.band.y, 'Toggling a bank grows below its unchanged header');
      }
      for (const edge of p.edges.filter(edge => edge.kind !== 'time')) {
        assert(edge.points[0].y > edge.points.at(-1).y, 'Inputs and readout travel upward');
        edge.points.slice(1).forEach((point, i) => assert(point.y <= edge.points[i].y, 'No downward detours'));
      }
      assert(p.edges.filter(edge => edge.kind === 'time').every(edge => joins.some(join => join.id === edge.to)), 'No direct h-to-h shortcut or feedback into raw x');
    }
    if (focus === 'stacked') {
      const lower = p.banks.find(bank => bank.layer === 1), upper = p.banks.find(bank => bank.layer === 2);
      assert.deepEqual(lower.joinedShape, [2, 12]); assert.deepEqual(upper.joinedShape, [2, 16]);
      assert.equal(p.output.id,upper.steps.at(-1).id,'Only the top layer terminal state enters readout');
      assert.equal(p.context,null,'No duplicate final-state card');
      for (const state of upper.steps) {
        const join = p.cards.find(card => card.role === 'concat' && card.bank === upper.id && card.time === state.time);
        const source = lower.steps[state.time - 1], previous = upper.steps[state.time - 2];
        assert.equal(join.inputFrom, source.id, 'Layer input is the same-position lower h, not x or a terminal context');
        assert.equal(join.hiddenFrom, previous?.id || null, 'Recurrent input stays within its own layer');
        assert.equal(join.inputRole, 'state'); assert.equal(join.inputPart, 'u'); assert.equal(join.inputDim, 8);
        assert.deepEqual(join.geometry.displayShape, [2, 16]);
        const layerEdge = p.edges.find(edge => edge.kind === 'layer' && edge.to === join.id);
        assert.equal(layerEdge.from, source.id); assert.equal(layerEdge.toPart, 'u');
        assert.deepEqual(layerEdge.points.at(-1), join.xPort);
        const feedback = p.edges.filter(edge => edge.kind === 'time' && edge.to === join.id);
        assert.equal(feedback.length, previous ? 1 : 0);
        if (previous) { assert.equal(feedback[0].from, previous.id); assert.deepEqual(feedback[0].points.at(-1), join.hPort); }
        const affine = p.edges.find(edge => edge.kind === 'affine' && edge.from === join.id);
        const update = p.edges.find(edge => edge.kind === 'update' && edge.from === affine.to);
        assert.equal(p.edges.find(e=>e.kind==='activation'&&e.from===update.to).to,state.id);assert.equal(affine.parameter,upper.parameter);
        assert.equal(affine.points.at(-1).y, upper.band.y + upper.band.height + 3);
        assert.equal(update.points[0].y, upper.band.y - 3);
      }
    }
    for (const card of p.cards) assert(card.x >= 0 && card.x + card.width <= p.width && card.y + card.height < p.height);
  }
  for (const edit of [m => m.groups[0].recurrentStack.presentation = focus === 'stacked' ? 'bidirectional' : 'stacked',
    m => m.groups[0].recurrentStack.readout.sources[0].time = 1, m => m.parameters[1].tensors[0].shape[0] += 1]) {
    const bad = structuredClone(model); edit(bad); assert.throws(() => validateModel(bad));
  }
}
console.log('PASS independent RNN lessons: shared inputs, opposite directions, same-position stacking, independent weights and terminal readout');
