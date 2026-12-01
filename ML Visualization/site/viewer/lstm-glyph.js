/* Vanilla LSTM: one packed parameter identity, two separately routed states. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const tensors = root.ModelAtlasTensorGlyph || (typeof module === 'object' ? require('./tensor-glyph') : null);
  const gates = ['f', 'i', 'g', 'o'];
  function plan(node, {width = 1044, expanded = true} = {}) {
    const {inputDim: d, hiddenDim: h, timeSteps: t, batchSize: batch} = node.recurrentCell;
    if (!Number.isFinite(width) || width < 884 || t !== 3) throw new Error('LSTM teaching timeline needs three explicit time steps and width >= 884');
    const columnWidth = (width - 48) / t, cell = Math.min(11.5, (columnWidth - 100) / (d + h) - 2), gap = 2;
    const slotsD = tensors.dimensionSlots(d), slotsH = tensors.dimensionSlots(h);
    const blocks = [], steps = [], feedback = [], memoryFeedback = [];
    const size = n => n * (cell + gap) - gap;
    const band = {x: 12, y: 222, width: width - 24, height: expanded ? 350 : 90};
    function matrix(id, shape, center, top, role, label, inBand = false, displayShape = shape.map(tensors.dimensionSlots), scale = cell, spacing = gap) {
      const geometry = tensors.plan(shape, {width: displayShape[1] * (scale + spacing) - spacing,
        height: displayShape[0] * (scale + spacing) - spacing, maxCell: scale, gap: spacing, displayShape});
      const block = {id, shape, geometry, left: center - geometry.width / 2, top, role, label, inBand};
      blocks.push(block); return block;
    }
    const concatY = band.y + band.height + 76, tokenY = concatY + size(batch) + 96;
    for (let time = 1; time <= t; time++) {
      const center = 24 + columnWidth * (time - .5);
      const state = matrix('state.' + time, [batch, h], center + 35, 135, 'state', 'h_' + time);
      const memory = matrix('memory.' + time, [batch, h], center - 70, 65, 'memory', 'c_' + time);
      const joined = matrix('joined.' + time, [batch, d + h], center, concatY, 'activation', `[x_${time} | h_${time - 1}]`, false, [batch, slotsD + slotsH]);
      const xCenter = joined.left + size(slotsD) / 2;
      const hCenter = joined.left + slotsD * (cell + gap) + size(slotsH) / 2;
      const input = matrix('input.' + time, [batch, d], xCenter, tokenY, 'input', 'x_' + time);
      const ports = {input: {x: center, y: band.y + band.height + 3},
        hiddenOut: {x: center + 35, y: band.y - 3}, memoryOut: {x: center - 70, y: band.y - 3},
        memoryIn: {x: center - columnWidth / 2 + 18, y: band.y - 3}};
      steps.push({time, center, state, memory, joined, input, xCenter, hCenter, ports});
    }
    for (let index = 0; index < t - 1; index++) {
      const step = steps[index], next = steps[index + 1], lane = (step.center + next.center) / 2;
      const start = {x: step.state.left + step.state.geometry.width + 4, y: step.state.top + size(batch) / 2};
      const end = {x: next.hCenter, y: concatY + size(batch) + 4};
      const below = band.y + band.height + 26;
      feedback.push({fromTime: step.time, toTime: next.time, start, end,
        curve: `M${start.x},${start.y}C${start.x + 26},${start.y} ${lane},${start.y} ${lane},${start.y + 40}` +
          `C${lane},${start.y + 76} ${lane},${below - 36} ${lane},${below}` +
          `C${lane},${end.y + 46} ${end.x},${end.y + 46} ${end.x},${end.y}`});
      const memoryStart = {x: step.memory.left + step.memory.geometry.width + 4, y: step.memory.top + size(batch) / 2};
      const memoryEnd = next.ports.memoryIn;
      memoryFeedback.push({fromTime: step.time, toTime: next.time, start: memoryStart, end: memoryEnd,
        curve: `M${memoryStart.x},${memoryStart.y}C${memoryStart.x + 50},${memoryStart.y} ${memoryEnd.x},${memoryStart.y} ${memoryEnd.x},${memoryStart.y + 50}` +
          `C${memoryEnd.x},${memoryStart.y + 80} ${memoryEnd.x},${memoryEnd.y - 30} ${memoryEnd.x},${memoryEnd.y}`});
    }
    let computation = null;
    if (expanded) {
      const mid = index => 24 + columnWidth * (index + .5), y = band.y;
      const scale = Math.min(3.6, (columnWidth - 64) / (8 * slotsH) - 1), spacing = 1;
      const small = (id, shape, x, top, role, label, display) => matrix(id, shape, x, top, role, label, true, display, scale, spacing);
      const packedSlots = 4 * slotsH;
      const input = small('compute.joined', [batch, d + h], mid(0) - 98, y + 99, 'activation', '[x | h]', [batch, slotsD + slotsH]);
      const weight = small('weight', [d + h, 4 * h], mid(0) + 33, y + 65, 'parameter', 'W [W_f | W_i | W_g | W_o]', [slotsD + slotsH, packedSlots]);
      const bias = small('bias', [1, 4 * h], mid(0) - 67, y + 204, 'parameter', 'b', [1, packedSlots]);
      const logits = small('compute.logits', [batch, 4 * h], mid(0) + 80, y + 202, 'operation', 'z = [z_f | z_i | z_g | z_o]', [batch, packedSlots]);
      const gateBlocks = gates.map((gate, index) => small('gate.' + gate, [batch, h], mid(0) - 111 + index * 74,
        y + 292, gate === 'g' ? 'activation' : 'gate', gate + '_t', [batch, slotsH]));
      const memory = [
        small('memory.f', [batch, h], mid(1) - 103, y + 101, 'gate', 'f_t', [batch, slotsH]),
        small('memory.previous', [batch, h], mid(1) - 33, y + 101, 'memory', 'c_(t-1)', [batch, slotsH]),
        small('memory.i', [batch, h], mid(1) + 38, y + 101, 'gate', 'i_t', [batch, slotsH]),
        small('memory.g', [batch, h], mid(1) + 108, y + 101, 'activation', 'g_t', [batch, slotsH]),
      ];
      const nextMemory = small('compute.memory', [batch, h], mid(1), y + 244, 'memory', 'c_t', [batch, slotsH]);
      const old = small('hidden.memory', [batch, h], mid(2) - 77, y + 101, 'memory', 'c_t', [batch, slotsH]);
      const outputGate = small('hidden.o', [batch, h], mid(2) + 77, y + 101, 'gate', 'o_t', [batch, slotsH]);
      const nextHidden = small('compute.state', [batch, h], mid(2), y + 260, 'state', 'h_t', [batch, slotsH]);
      computation = {input, weight, bias, logits, gates: gateBlocks, memory, nextMemory, old, outputGate, nextHidden, mid};
    }
    return {width, height: tokenY + size(batch) + 88, band, expanded, blocks, steps, feedback, memoryFeedback,
      cell, gap, columnWidth, batchSize: batch, inputDim: d, hiddenDim: h, timeSteps: t, xSlots: slotsD, hSlots: slotsH, computation};
  }
  function equation(node) {
    const {inputDim: d, hiddenDim: h, batchSize: batch} = node.recurrentCell;
    return `[x_t | h_(t-1)] [${batch},${d + h}] × W [${d + h},${4 * h}] + b [1,${4 * h}] → [z_f | z_i | z_g | z_o]; ` +
      'f,i,o = sigmoid(z_f,z_i,z_o); g = tanh(z_g); c_t = f_t ⊙ c_(t-1) + i_t ⊙ g_t; h_t = o_t ⊙ tanh(c_t)';
  }
  function el(tag, attributes = {}, text) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    if (text !== undefined) {
      if (tag === 'text' && attributes.class !== 'recurrent-token') (root.ModelAtlasMathText || require('./math-text')).set(node, text);
      else node.textContent = text;
    }
    return node;
  }
  function draw(parent, node, options = {}) {
    const result = plan(node, options), {band, expanded, steps, computation: c, inputDim: d, hiddenDim: h, batchSize: batch} = result;
    const group = el('g', {class: 'recurrent-operation lstm-operation', 'data-cell-type': 'lstm',
      'data-band-expanded': expanded, 'data-batch-size': batch, 'data-time-steps': steps.length,
      role: 'group', 'aria-label': equation(node)});
    parent.append(group);
    function text(target, value, x, y, cls = 'recurrent-note', anchor = 'middle') {
      target.append(el('text', {class: cls, x, y, 'text-anchor': anchor}, value));
    }
    function arrow(target, end, direction, role) {
      const points = direction === 'right' ? [[-6, -3], [0, 0], [-6, 3]] : direction === 'down' ? [[-3, -6], [0, 0], [3, -6]] : [[-3, 6], [0, 0], [3, 6]];
      target.append(el('path', {class: 'recurrent-arrow ' + role,
        d: points.map(([x, y], index) => `${index ? 'L' : 'M'}${end.x + x},${end.y + y}`).join('') + 'Z'}));
    }
    function path(target, curve, role, attrs = {}) {
      target.append(el('path', {class: 'lstm-link ' + role, d: curve, fill: 'none', style: 'fill:none', ...attrs}));
    }
    function link(target, start, end, role, direction = 'up', attrs = {}) {
      const vertical = direction !== 'right', sign = direction === 'up' ? -1 : 1;
      const handle = Math.min(30, Math.hypot(end.x - start.x, end.y - start.y) * .4);
      path(target, `M${start.x},${start.y}C${start.x + (vertical ? 0 : handle)},${start.y + (vertical ? sign * handle : 0)} ` +
        `${end.x - (vertical ? 0 : handle)},${end.y - (vertical ? sign * handle : 0)} ${end.x},${end.y}`, role, attrs);
      arrow(target, end, direction, role);
    }
    const ribbon = el('g', {class: 'parameter-reference recurrent-parameter-band', 'data-parameter': node.recurrentCell.parameter,
      'data-time-uses': steps.length, role: 'button', tabindex: 0, 'aria-label': 'Inspect shared LSTM parameters', style: 'pointer-events:all'});
    ribbon.append(el('rect', {class: 'recurrent-band-body', x: band.x, y: band.y, width: band.width, height: band.height, rx: 9}));
    const toggle = el('g', {class: 'recurrent-band-toggle', 'data-owner': node.id, role: 'button', tabindex: 0,
      'aria-expanded': expanded, 'aria-label': `${expanded ? 'Collapse' : 'Expand'} shared LSTM calculation`});
    toggle.append(el('rect', {x: band.x, y: band.y, width: band.width, height: 38, style: 'fill:transparent;stroke:none'}));
    text(toggle, 'ONE SHARED LSTM CELL', band.x + 18, band.y + 26, 'recurrent-band-title', 'start');
    text(toggle, 'Every t: gates → memory → hidden', result.width / 2, band.y + 26);
    text(toggle, `W [${d + h},${4 * h}] · b [1,${4 * h}]`, band.x + band.width - 60, band.y + 26, 'recurrent-note', 'end');
    const control = el('g', {class: 'recurrent-band-control', transform: `translate(${band.x + band.width - 38},${band.y + 7})`});
    control.append(el('rect', {width: 28, height: 24, rx: 4})); text(control, expanded ? '−' : '+', 14, 17);
    toggle.append(control); ribbon.append(toggle); group.append(ribbon);
    const disclosure = event => { event.preventDefault(); event.stopPropagation(); options.onToggleBand?.(); };
    toggle.addEventListener('click', disclosure);
    toggle.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) disclosure(event); });
    const inspect = event => { event.preventDefault(); event.stopPropagation(); expanded ? options.onParameter?.(node.recurrentCell.parameter) : options.onToggleBand?.(); };
    ribbon.addEventListener('click', inspect);
    ribbon.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) inspect(event); });
    if (!expanded) {
      text(ribbon, 'f, i, o = sigmoid · g = tanh', band.x + 18, band.y + 55, 'recurrent-note', 'start');
      text(ribbon, 'c_t = f_t ⊙ c_(t-1) + i_t ⊙ g_t       h_t = o_t ⊙ tanh(c_t)', band.x + 18, band.y + 75, 'recurrent-note', 'start');
    }
    const routes = el('g', {class: 'recurrent-routes'}); group.append(routes);
    for (const block of result.blocks) {
      const target = block.inBand ? ribbon : group;
      const matrix = el('g', {class: 'recurrent-matrix', 'data-part': block.id, 'data-role': block.role,
        'data-symbolic-shape': block.shape.join(','), transform: `translate(${block.left},${block.top})`});
      target.append(matrix);
      const {group: cells} = tensors.renderCells(matrix, block.shape, {width: block.geometry.width, height: block.geometry.height,
        maxCell: block.geometry.cell, gap: block.geometry.gap, displayShape: block.geometry.displayShape});
      if (block.id.startsWith('joined.') || block.id === 'compute.joined') {
        for (const square of cells.children) square.setAttribute('data-concat-part', +square.dataset.col < d ? 'x' : 'h');
      }
      if (['weight', 'bias', 'compute.logits'].includes(block.id)) {
        for (const square of cells.children) square.setAttribute('data-gate', gates[Math.floor(+square.dataset.col / h)]);
      }
      const input = block.id.startsWith('input.'), center = block.geometry.width / 2;
      text(matrix, block.label, center, input ? block.geometry.height + 18 : -23, 'recurrent-label');
      text(matrix, `[${block.shape.join(',')}]`, center, input ? block.geometry.height + 34 : -8, 'recurrent-shape');
    }
    if (c) {
      const {mid} = c, y = band.y;
      text(ribbon, '×', mid(0) - 55, y + 110, 'recurrent-operator');
      text(ribbon, '+', mid(0) - 147, y + 213, 'recurrent-operator');
      text(ribbon, '=', mid(0) + 8, y + 213, 'recurrent-operator');
      text(ribbon, `One bias row → ${batch} rows`, mid(0) - 67, y + 232);
      c.gates.forEach((gate, index) => {
        text(ribbon, index === 2 ? 'tanh' : 'sigmoid', gate.left + gate.geometry.width / 2, y + 249);
        text(ribbon, ['Forget', 'Write', 'Candidate', 'Expose'][index], gate.left + gate.geometry.width / 2, y + 326);
      });
      text(ribbon, 'KEEP + WRITE', mid(1), y + 58, 'lstm-section-title');
      text(ribbon, '⊙', mid(1) - 68, y + 109, 'recurrent-operator');
      text(ribbon, '+', mid(1) + 2, y + 109, 'recurrent-operator');
      text(ribbon, '⊙', mid(1) + 73, y + 109, 'recurrent-operator');
      text(ribbon, 'Keep old memory', mid(1) - 68, y + 143);
      text(ribbon, 'Write candidate', mid(1) + 73, y + 143);
      link(ribbon, {x: mid(1), y: y + 153}, {x: mid(1), y: y + 195}, 'c', 'down');
      text(ribbon, 'c_t = f_t ⊙ c_(t-1) + i_t ⊙ g_t', mid(1), y + 300);
      text(ribbon, '⊙ = elementwise multiply', mid(1), y + 326);
      text(ribbon, 'EXPOSE HIDDEN STATE', mid(2), y + 58, 'lstm-section-title');
      text(ribbon, 'tanh', mid(2) - 77, y + 153);
      text(ribbon, 'sigmoid(z_o)', mid(2) + 77, y + 142);
      const center = {x: mid(2), y: y + 188};
      link(ribbon, {x: mid(2) - 77, y: y + 164}, {x: center.x - 14, y: center.y}, 'c', 'right');
      path(ribbon, `M${mid(2) + 77},${y + 151}C${mid(2) + 77},${y + 174} ${center.x + 35},${center.y} ${center.x + 14},${center.y}`, 'gate');
      text(ribbon, '⊙', center.x, center.y + 6, 'recurrent-operator');
      link(ribbon, {x: center.x, y: center.y + 18}, {x: center.x, y: y + 220}, 'h', 'down');
      text(ribbon, 'h_t = o_t ⊙ tanh(c_t)', mid(2), y + 300);
      text(ribbon, 'Same h width; an extra c state', mid(2), y + 326);
    }
    for (const step of steps) {
      const {time, state, memory, joined, input, center, ports, xCenter, hCenter} = step;
      text(group, 't = ' + time, center, 15, 'recurrent-time-label');
      link(routes, ports.hiddenOut, {x: center + 35, y: state.top + state.geometry.height + 3}, 'h', 'up', {'data-flow': 'hidden-output', 'data-time': time});
      link(routes, ports.memoryOut, {x: center - 70, y: memory.top + memory.geometry.height + 3}, 'c', 'up', {'data-flow': 'memory-output', 'data-time': time});
      const start = {x: joined.left + joined.geometry.width + 3, y: joined.top + joined.geometry.height / 2};
      const lane = start.x + 25, turnY = ports.input.y + 24;
      path(routes, `M${start.x},${start.y}C${lane},${start.y} ${lane},${start.y - 18} ${lane},${turnY + 20}` +
        `C${lane},${turnY} ${ports.input.x},${turnY} ${ports.input.x},${ports.input.y}`, 'input', {'data-flow': 'compute-input', 'data-time': time});
      arrow(routes, ports.input, 'up', '');
      link(routes, {x: xCenter, y: input.top - 3}, {x: xCenter, y: joined.top + joined.geometry.height + 3}, 'x', 'up', {'data-flow': 'input-concat', 'data-time': time});
      node.recurrentCell.tokenSequences.forEach((sentence, row) => {
        const token = sentence[time - 1], rowY = input.top + row * (result.cell + result.gap) + result.cell / 2;
        const word = el('text', {class: 'recurrent-token', 'data-time': time, 'data-batch-row': row,
          'data-embedding': JSON.stringify(node.recurrentCell.tokenEmbeddings[token]), x: input.left - 33, y: rowY,
          'text-anchor': 'end', 'dominant-baseline': 'central', style: `font-size:${(result.cell + result.gap) * .75}px`}, token);
        group.append(word);
        link(routes, {x: input.left - 25, y: rowY}, {x: input.left - 3, y: rowY}, 'x', 'right', {'data-token': token});
      });
      if (time === 1) {
        text(group, 'h_0 = zeros', hCenter, joined.top + joined.geometry.height + 21);
        text(group, 'c_0 = zeros', ports.memoryIn.x, band.y - 50, 'lstm-memory-note');
        link(routes, {x: ports.memoryIn.x, y: band.y - 38}, ports.memoryIn, 'c', 'down', {'data-flow': 'initial-memory'});
      }
      if (time === steps.length) text(group, `Only h_${time} → Readout`, center + 47, state.top + state.geometry.height + 23, 'recurrent-final-label', 'start');
    }
    for (const [edges, role, part] of [[result.feedback, 'h', 'h'], [result.memoryFeedback, 'c', 'cell-memory']]) {
      for (const edge of edges) {
        routes.append(el('path', {class: 'recurrent-feedback-halo', d: edge.curve, fill: 'none', style: 'fill:none'}));
        path(routes, edge.curve, role, {'data-from-time': edge.fromTime, 'data-to-time': edge.toTime,
          'data-target-part': part, 'data-delay': 'next-time-step'});
        arrow(routes, edge.end, role === 'c' ? 'down' : 'up', role);
      }
    }
    text(group, 'Blue h → next concat     Teal c → separate memory input (not concatenated)', result.width / 2, result.height - 27);
    text(group, `${batch} independent sentence rows · Same fixed teaching embeddings · No training`, result.width / 2, result.height - 10);
    return {group, ...result};
  }
  const api = {plan, draw, equation};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasLSTMGlyph = api;
})(globalThis);
